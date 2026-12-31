import type { AddressInfo } from "node:net";
import { serve, type ServerType } from "@hono/node-server";
import type { PastVisit } from "@stunt-double/shared";
import { Hono } from "hono";
import { afterAll, beforeAll, expect, test } from "vitest";
import { signInWithWorkOs } from "../../../server/src/accounts/workos.ts";
import { openSite, type Site } from "../testing.ts";
import { findVisits } from "./find.ts";

const visit = (host: string, outcome: PastVisit["outcome"], headline = ""): PastVisit =>
  ({ host, outcome, headline, status: outcome ? "ready" : "cancelled" }) as PastVisit;

test("a visit is found by its site, its verdict or a word in it", () => {
  const all = [
    visit("parcel.example", "scam", "It wanted your card"),
    visit("shop.example", "nothing_bad_this_time"),
    visit("bank.example", "scam", "It wanted your password"),
    visit("old.example", null),
  ];
  const hosts = (words: string, title: string | null = null) =>
    findVisits(all, words, title).map(({ host }) => host);
  expect(hosts("  ")).toHaveLength(4);
  expect(hosts("CARD")).toEqual(["parcel.example"]);
  expect(hosts("scam bank")).toEqual(["bank.example"]);
  expect(hosts("", "Called off")).toEqual(["old.example"]);
  expect(hosts("card", "Called off")).toEqual([]);
});

let site: Site;
let workos: ServerType;
beforeAll(async () => {
  // Stands in for the pages of WorkOS: whoever comes is Ada, and is sent straight back.
  const pages = new Hono();
  pages.get("/user_management/authorize", (c) => {
    // The address of the site is only known once it runs.
    const back = new URL("/signed-in", site.address);
    back.search = new URLSearchParams({
      code: "ada",
      state: c.req.query("state") ?? "",
    }).toString();
    return c.redirect(back.href);
  });
  pages.post("/user_management/authenticate", (c) =>
    c.json({ user: { id: "user_1", email: "ada@example.com", email_verified: true } }),
  );
  workos = serve({ fetch: pages.fetch, hostname: "127.0.0.1", port: 0 });
  await new Promise((resolve) => workos.once("listening", resolve));
  const address = `http://127.0.0.1:${(workos.address() as AddressInfo).port}`;
  site = await openSite({
    signIn: signInWithWorkOs({ clientId: "client_1", site: "http://localhost", address }),
  });
}, 60_000);
afterAll(async () => {
  await site.close();
  workos.close();
}, 30_000);

test("signing in brings earlier visits along, and signing out leaves nothing behind", async () => {
  const { page, problems } = await site.open();
  await page.getByLabel("Message or link").fill("https://small-shop.example.com/");
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/case\//);
  await page.goto(site.address + "visits");
  await page.getByRole("link", { name: "Sign in" }).click();
  await page.getByText("You’re signed in as ada@example.com").waitFor();
  expect(await page.locator(".poster").count()).toBe(1);

  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByText("You haven’t sent a Double anywhere yet").waitFor();
  await page.getByRole("link", { name: "Sign in" }).waitFor();
  expect(problems).toEqual([]);
}, 60_000);

test("the privacy page names only the services that this site uses", async () => {
  const { page } = await site.open();
  const named = async (): Promise<string[]> => {
    await page.goto(site.address + "privacy");
    await page.getByText("Deepgram", { exact: true }).waitFor();
    return [
      ...(await page.locator("dt").allInnerTexts()),
      ...(await page.locator("h2").allInnerTexts()),
    ];
  };
  // Nobody said what is left out, so nothing is hidden.
  expect(await named()).toEqual(expect.arrayContaining(["AgentMail", "Emails you forward"]));
  await page.route("**/api/left-out", (route) =>
    route.fulfill({ json: { services: ["AgentMail", "Tigris"] } }),
  );
  const names = await named();
  expect(names).toEqual(expect.arrayContaining(["Fly.io", "Box", "WorkOS", "Your visits"]));
  for (const gone of ["AgentMail", "Tigris", "Emails you forward"])
    expect(names).not.toContain(gone);
});
