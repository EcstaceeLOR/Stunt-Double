import type { Page } from "playwright-core";
import { afterAll, beforeAll, expect, test } from "vitest";
import { objections, openSite, QR_CODE, type Site } from "../testing.ts";

let site: Site;
beforeAll(async () => {
  site = await openSite();
}, 60_000);
afterAll(() => site.close(), 30_000);

/** What Android does when somebody picks Stunt Double in the share menu. */
async function share(page: Page, words: Record<string, string>, png?: string): Promise<void> {
  await page.evaluate(() =>
    navigator.serviceWorker.controller
      ? undefined
      : new Promise((resolve) => {
          navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true });
        }),
  );
  await page.evaluate(
    ([fields, picture]) => {
      const form = document.createElement("form");
      Object.assign(form, { method: "post", enctype: "multipart/form-data", action: "/share" });
      for (const [name, value] of Object.entries(fields)) {
        const field = Object.assign(document.createElement("input"), { name, value });
        form.append(field);
      }
      if (picture) {
        const bytes = Uint8Array.from(atob(picture), (letter) => letter.charCodeAt(0));
        const files = new DataTransfer();
        files.items.add(new File([bytes], "code.png", { type: "image/png" }));
        const field = Object.assign(document.createElement("input"), {
          type: "file",
          name: "picture",
        });
        field.files = files.files;
        form.append(field);
      }
      document.body.append(form);
      form.submit();
    },
    [words, png] as const,
  );
}

const phone = {
  viewport: { width: 390, height: 844 },
  serviceWorkers: "allow",
} as const;

test("a message shared from the phone sets off without any typing", async () => {
  const { page, problems } = await site.open(phone);
  const opened: string[] = [];
  page.on("request", (request) => opened.push(request.url()));
  const text = "Swiftwing: pay £1.99 at https://parcel-fee.example.com/";
  // Some apps put the same words in two places.
  await share(page, { title: "", text, url: text });
  await page.waitForURL(/\/case\/case_/);
  const reply = await page.request.get(page.url().replace("/case/", "/api/cases/"));
  expect(await reply.json()).toMatchObject({ url: "https://parcel-fee.example.com/" });
  await page.getByRole("button", { name: "Call it off" }).click();
  // The phone itself never went near the link.
  expect(
    opened.filter((url) => !url.startsWith(site.address) && !/^(data|blob):/.test(url)),
  ).toEqual([]);
  expect(problems).toEqual([]);
}, 40_000);

test("a shared picture is read, and waits for a yes", async () => {
  const { page, problems } = await site.open(phone);
  await share(page, {}, QR_CODE);
  await page.getByText("This is what the picture says.").waitFor();
  expect(await page.getByLabel("Message or link").inputValue()).toBe(
    "https://parcel-fee.example.com/",
  );
  // Coming back later doesn’t bring it up again.
  await page.reload();
  expect(new URL(page.url()).search).toBe("");
  expect(await page.getByLabel("Message or link").inputValue()).toBe("");
  expect(problems).toEqual([]);
}, 40_000);

test("everything a phone needs to install it is there", async () => {
  const { page } = await site.open(phone);
  const link = await page.locator('link[rel="manifest"]').getAttribute("href");
  const reply = await page.request.get(new URL(link!, site.address).href);
  const { icons, share_target: target } = (await reply.json()) as {
    icons: { src: string }[];
    share_target: { action: string };
  };
  expect(target.action).toBe("/share");
  for (const { src } of icons)
    expect((await page.request.get(new URL(src, site.address).href)).ok(), src).toBe(true);
  // Before the worker is there, sharing at least ends up on the first page.
  const early = await page.request.post(`${site.address}share`, { multipart: { text: "hi" } });
  expect(early.url()).toBe(site.address);
}, 40_000);

test("shows where to forward emails to, if there is a mailbox", async () => {
  const { page, problems } = await site.open();
  await page.goto(site.address + "phone");
  await page.getByRole("heading", { name: "iPhone" }).waitFor();
  expect(await page.getByRole("heading", { name: "Email" }).count()).toBe(0);
  await page.route("**/api/mail", (route) => route.fulfill({ json: { address: "sd@mail.test" } }));
  await page.reload();
  await page.getByText("sd@mail.test").waitFor();
  expect(await objections(page)).toEqual([]);
  expect(problems).toEqual([]);
});
