import { type CaseId, CaseView, type MyVisits } from "@stunt-double/shared";
import { practiceAddress } from "@stunt-double/shared/practice";
import { afterEach, beforeEach, expect, test } from "vitest";
import { FollowUps } from "./follow-ups.ts";
import { openAgentMail } from "./agentmail.ts";
import { comesBack, openPostedSite, type PostedSite, settled } from "./testing.ts";

let site: PostedSite;
let { db, store, post, us } = {} as PostedSite;
beforeEach(async () => {
  site = await openPostedSite();
  ({ db, store, post, us } = site);
});
afterEach(() => {
  site.close();
});

/** What the hourly look on Fly does. */
const everyHour = async () => site.app.request("/api/mail", { method: "POST" });
const ask = (method: string, path: string, who = "a", body?: object) =>
  site.app.request(`/api${path}`, {
    method,
    headers: { "content-type": "application/json", cookie: `visitor=${who.repeat(43)}` },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
const see = async (id: CaseId, who = "a") =>
  CaseView.parse(await (await ask("GET", `/cases/${id}`, who)).json());
const lent = () => [...post.inboxes.keys()].filter((address) => address !== us);

/** A Double goes there and comes back. The page asked for an email address, and got it or not. */
function visit(id: CaseId, got = true): void {
  const run = store.startRun(id, { name: `d-${id}`, templateVersion: "v", persona: null });
  store.addStep({
    ...{ runId: run.id, at: 1, note: "It wants an address.", action: "type", pageTitle: "Pay" },
    ...{ pageUrl: "https://bad-post.top/", speaksToAi: false, blockedBy: null, target: null },
    requested: ["email"],
    handedOver: got ? ["email"] : [],
  });
  store.finishRun(run.id, "goal_reached");
  comesBack(store, id);
}
async function scam(who = "a", url = "https://bad-post.top/fee"): Promise<CaseId> {
  const { id } = CaseView.parse(await (await ask("POST", "/cases", who, { text: url })).json());
  visit(id);
  return id;
}
/** Sends the second Double, the one with the mailbox. */
async function watched(who = "a", got = true, url?: string): Promise<[CaseId, string]> {
  const before = lent();
  const reply = await ask("POST", `/cases/${await scam(who, url)}/watch`, who);
  expect(reply.status).toBe(201);
  const { id } = CaseView.parse(await reply.json());
  const address = lent().find((one) => !before.includes(one)) ?? "";
  visit(id, got);
  return [id, address];
}

test("a scheduled check adds new messages to the right case", async () => {
  const [mine, hers] = await watched("a");
  const [others, his] = await watched("b", true, "https://bad-bank.top/");
  expect(hers).toMatch(/^[a-z]+\.[a-z]+\d{4}@agentmail\.to$/);
  post.arrives(hers, {
    from: "Post <billing@bad-post.top>",
    subject: "Your parcel is still waiting",
    text: "",
    html: '<p>Dear customer,</p><a href="https://bad-post.top/again?id=7">Pay now</a>',
    labels: ["received", "unauthenticated"],
    attachments: [
      { attachment_id: "f", filename: "bill.exe", content_type: "application/x", size: 9 },
    ],
  });
  post.arrives(his, { from: "bank@bad-bank.top", subject: "Hello", text: "Call us." });
  await everyHour();
  await settled(() => {
    expect(db.prepare("SELECT * FROM follow_ups").all()).toHaveLength(2);
  });

  const { watching } = await see(mine);
  expect(watching).toMatchObject({ over: false, given: true });
  expect(watching?.emails).toEqual([
    {
      at: expect.any(Number) as number,
      from: "Post <billing@bad-post.top>",
      subject: "Your parcel is still waiting",
      text: "Dear customer,\nPay now",
      links: ["https://bad-post.top/again?id=7"],
      files: ["bill (exe)"],
    },
  ]);
  expect((await see(others, "b")).watching?.emails.map(({ text }) => text)).toEqual(["Call us."]);
  const { visits } = (await (await ask("GET", "/visits")).json()) as MyVisits;
  expect(visits.map(({ emails }) => emails).toSorted()).toEqual([0, 1]);

  // Nobody answers a scammer, or even fetches what came with the email. A second look finds nothing.
  await settled(() => {
    expect(post.mails.size).toBe(0);
  });
  await everyHour();
  expect(post.answers).toEqual([]);
  expect(post.asked.filter((what) => /attachments|reply/.test(what))).toEqual([]);
  expect((await see(mine)).watching?.emails).toHaveLength(1);
});

test("mailboxes are removed when watching ends", async () => {
  const [stopped, first] = await watched("a");
  post.arrives(first, { subject: "One", text: "Pay." });
  expect((await ask("DELETE", `/cases/${stopped}/watch`)).status).toBe(204);
  expect(lent()).toEqual([]);
  // What had come by then is kept.
  expect((await see(stopped)).watching).toMatchObject({ over: true, given: true });

  const [deleted] = await watched("b");
  expect(lent()).toHaveLength(1);
  await ask("DELETE", `/cases/${deleted}`, "b");
  await settled(() => {
    expect(lent()).toEqual([]);
  });

  const [late, last] = await watched("c");
  post.arrives(last, { subject: "In time", text: "Pay." });
  const later = new FollowUps({
    ...{ db, store, changed: () => undefined, now: () => Date.now() + 8 * 86_400_000 },
    log: { debug: () => undefined, info: () => undefined, warn: fail, error: fail },
    findPost: () => {
      const more = { site: "https://stunt.example.net", send: post.send };
      return Promise.resolve(openAgentMail("https://mail.internal/", more));
    },
  });
  await later.check();
  expect(lent()).toEqual([]);
  expect(later.of(late)).toMatchObject({ over: true, emails: [{ subject: "In time" }] });
  expect(post.inboxes.has(us)).toBe(true);
});
function fail(message: string): void {
  throw new Error(message);
}

test("a mailbox that no page took the address of goes right away", async () => {
  const [id] = await watched("a", false);
  await everyHour();
  await settled(() => {
    expect(lent()).toEqual([]);
  });
  expect((await see(id)).watching).toMatchObject({ over: true, given: false, emails: [] });
});

test("only real scams that asked for an address are watched, two at a time", async () => {
  const practice = await scam("p", practiceAddress("parcel-fee"));
  expect((await ask("POST", `/cases/${practice}/watch`, "p")).status).toBe(409);
  const [id] = await watched("a");
  expect((await ask("POST", `/cases/${id}/watch`, "b")).status).toBe(404);
  await watched("b", true, "https://bad-bank.top/");
  const third = await ask("POST", `/cases/${await scam("c", "https://third.top/")}/watch`, "c");
  expect(third.status).toBe(503);
  expect(await third.json()).toMatchObject({ error: "no_mailbox" });
  // It doesn’t leave a visit behind that never starts.
  expect(store.casesByStatus("checking")).toEqual([]);
  expect(lent()).toHaveLength(2);
});
