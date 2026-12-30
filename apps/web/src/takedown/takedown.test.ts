import type { Takedown } from "@stunt-double/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { openSite, type Site } from "../testing.ts";

let site: Site;
beforeAll(async () => {
  site = await openSite();
}, 60_000);
afterAll(() => site.close(), 30_000);

const REPORT: Takedown = {
  practice: false,
  page: "https://paypal-secure.top/pay",
  subject: "Scam page at paypal-secure[.]top",
  text: "Hello,\n\nhxxps://paypal-secure[.]top/pay",
  contacts: [
    { role: "host", name: "Cheap Hosting", email: "abuse@host.example" },
    { role: "registrar", name: "Cloudflare, Inc.", email: "abuse@cloudflare.com" },
  ],
  brand: { name: "PayPal", site: "paypal.com" },
};
const open = async (report: Takedown | null) => {
  const { page, problems } = await site.open();
  await page.route("**/api/cases/*/report", (route) =>
    report ? route.fulfill({ json: report }) : route.fulfill({ status: 409, json: {} }),
  );
  await page.goto(`${site.address}case/case_${"0".repeat(22)}/report`);
  await page.getByText(/^(Nothing has been sent|This was one|There’s no report)/).waitFor();
  return { page, problems };
};

test("the person can change the report, and only they can send it", async () => {
  const { page, problems } = await open(REPORT);
  const sent: string[] = [];
  page.on("request", (request) => sent.push(request.url()));
  await page.getByLabel("Your report").fill("Dear host,\nplease look.");
  const mail = page.getByRole("link", { name: "Write to abuse@host.example" });
  const { protocol, pathname, searchParams } = new URL((await mail.getAttribute("href"))!);
  expect([protocol, pathname]).toEqual(["mailto:", "abuse@host.example"]);
  expect(Object.fromEntries(searchParams)).toEqual({
    subject: REPORT.subject,
    body: "Dear host,\r\nplease look.",
  });
  // Cloudflare throws emails away, so people are sent to its form.
  await page.getByRole("link", { name: "Open abuse.cloudflare.com" }).waitFor();
  // Nothing on the page leads to the scam.
  const links = await page
    .getByRole("link")
    .evaluateAll((all) => all.map((link) => (link as HTMLAnchorElement).hostname));
  expect(links).not.toContain("paypal-secure.top");
  expect(sent).toEqual([]);
  expect(problems).toEqual([]);
}, 30_000);

test("there is nobody to send a report about our own traps to", async () => {
  const { page } = await open({ ...REPORT, practice: true, contacts: [], brand: null });
  expect(await page.getByRole("link", { name: /^(Write to|Open)/ }).count()).toBe(0);
  const { page: none } = await open(null);
  await none.getByRole("link", { name: "Go back to the visit" }).waitFor();
}, 30_000);
