import { CaseView, type Watching } from "@stunt-double/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { checkLink } from "../../../server/src/links/check-link.ts";
import { objections, openSite, type Site } from "../testing.ts";

let site: Site;
beforeAll(async () => {
  site = await openSite();
}, 60_000);
afterAll(() => site.close(), 30_000);

const ID = `case_${"0".repeat(22)}`;
const NEXT = `case_${"1".repeat(22)}`;
const RUN = `run_${"0".repeat(22)}`;
const SCAM = CaseView.parse({
  ...{ id: ID, status: "ready", url: "https://bad-post.top/fee", failureReason: null },
  ...{ createdAt: 1, updatedAt: 1, ahead: null, signals: [], share: null, watching: null },
  link: checkLink("https://bad-post.top/fee"),
  runs: [
    {
      ...{ id: RUN, attempt: 1, templateVersion: "v", persona: null, stopReason: "goal_reached" },
      ...{ startedAt: 1, finishedAt: 2, stages: [], media: [] },
      steps: [
        {
          ...{ id: `step_${"0".repeat(22)}`, runId: RUN, index: 0, at: 1, action: "type" },
          ...{ note: "It wants an address.", pageUrl: "https://bad-post.top/", pageTitle: "Pay" },
          ...{ requested: ["email"], handedOver: ["email"], speaksToAi: false },
          ...{ blockedBy: null, target: null },
        },
      ],
    },
  ],
  verdict: {
    ...{ outcome: "scam", headline: "It wanted your card.", turningPoint: null, createdAt: 1 },
    claims: [{ text: "It asked for a card.", evidence: [`step_${"0".repeat(22)}`] }],
  },
});
const LETTER: Watching["emails"][number] = {
  at: 1_800_000_000_000,
  from: "Post <billing@bad-post.top>",
  subject: "Your parcel is still waiting",
  text: "Dear customer,\nPay now",
  links: ["https://bad-post.top/again?id=7"],
  files: ["bill (exe)"],
};

async function open(watching: Watching | null) {
  const { page, problems } = await site.open();
  await page.route("**/api/cases/*/live", (route) => {
    const now = { ...SCAM, id: route.request().url().includes(NEXT) ? NEXT : ID, watching };
    return route.fulfill({
      contentType: "text/event-stream",
      body: `data: ${JSON.stringify(now)}\n\n`,
    });
  });
  await page.route("**/api/cases/*/voice", (route) => route.fulfill({ json: {} }));
  await page.route("**/api/cases/*/proof", (route) =>
    route.fulfill({ json: { can: false, url: null } }),
  );
  await page.route("**/api/mail", (route) => route.fulfill({ json: { address: "sd@mail.test" } }));
  await page.goto(`${site.address}case/${ID}`);
  return { page, problems };
}

test("offers to keep watching, and goes to the new visit", async () => {
  const { page, problems } = await open(null);
  const button = page.getByRole("button", { name: "Keep watching them" });
  let full = true;
  await page.route("**/api/cases/*/watch", (route) =>
    full
      ? route.fulfill({ json: { error: "no_mailbox", message: "All our mailboxes are in use." } })
      : route.fulfill({ status: 201, json: { id: NEXT } }),
  );
  await button.click();
  await page.getByText("All our mailboxes are in use.").waitFor();
  full = false;
  await button.click();
  await page.waitForURL(`**/case/${NEXT}`);
  expect(problems).toEqual([]);
}, 30_000);

test("shows what the scammer wrote as words, and nothing in it can be tapped", async () => {
  const { page, problems } = await open({
    ...{ until: 1_800_100_000_000, over: false, given: true, emails: [LETTER] },
  });
  await page.getByRole("heading", { name: "Then they wrote." }).waitFor();
  await page.getByText("With it came bill (exe). Nobody opened that.").waitFor();
  const links = await page
    .getByRole("link")
    .evaluateAll((all) => all.map((link) => (link as HTMLAnchorElement).hostname));
  expect(links).not.toContain("bad-post.top");
  expect(await objections(page)).toEqual([]);

  const asked: unknown[] = [];
  await page.route("**/api/cases", (route) => {
    asked.push(route.request().postDataJSON());
    return route.fulfill({ status: 201, json: { id: NEXT } });
  });
  await page.route("**/api/cases/*/watch", (route) => route.fulfill({ status: 204 }));
  await page.getByRole("button", { name: "Stop watching" }).click();
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await page.getByText("the mailbox is gone").waitFor();
  await page.getByRole("button", { name: "Send a Double to https://bad-post.top/again" }).click();
  await page.waitForURL(`**/case/${NEXT}`);
  expect(asked).toEqual([{ text: LETTER.links[0] }]);
  expect(problems).toEqual([]);
}, 30_000);
