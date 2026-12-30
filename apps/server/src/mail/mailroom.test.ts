import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type CaseId, SharedVisit } from "@stunt-double/shared";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Accounts } from "../accounts/accounts.ts";
import { assemble, type StuntDouble } from "../assemble.ts";
import { CaseStore } from "../store/case-store.ts";
import { DATABASE, openDatabase } from "../store/database.ts";
import { openAgentMail } from "./agentmail.ts";
import { PretendAgentMail, type PretendMail } from "./pretend-agentmail.ts";

const quiet = () => undefined;
const never = () => Promise.reject(new Error("Nobody asks"));
const SITE = "https://stunt.example.net";

let dir: string;
let site: StuntDouble;
let db: ReturnType<typeof openDatabase>;
let store: CaseStore;
let post: PretendAgentMail;
let us: string;
let read: Uint8Array[];

const knock = async () => site.app.request("/api/mail", { method: "POST" });
/** Until every email has been looked at. */
const settled = (check: () => void) => vi.waitFor(check, { timeout: 5000, interval: 20 });

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "stunt-double-mail-"));
  post = new PretendAgentMail();
  read = [];
  site = assemble({
    dataDir: dir,
    site: SITE,
    // No Double can be made here, so visits wait in line until a test ends them.
    doubles: {
      template: () => new Promise(quiet),
      copy: never,
      wake: never,
      list: () => Promise.resolve([]),
      destroy: () => Promise.resolve(),
    },
    atOnce: 0,
    emailDomain: "example.com",
    dailyBudgetUsd: 1,
    runLimits: { steps: 5, seconds: 10 },
    log: { debug: quiet, info: quiet, warn: quiet, error: quiet },
    push: () => Promise.resolve("sent"),
    decideFor: () => never,
    judge: never,
    lookUp: () => Promise.resolve([]),
    signIn: { start: () => "", finish: never, leave: () => "" },
    readPicture: (picture) => {
      read.push(picture);
      return Promise.resolve("Royal Mail: pay at https://bad-post.top/fee");
    },
    findPost: () =>
      Promise.resolve(openAgentMail("https://mail.internal/", { site: SITE, send: post.send })),
  });
  await site.start();
  await settled(() => {
    expect(post.inboxes.size).toBe(1);
  });
  us = [...post.inboxes.keys()][0] ?? "";
  db = openDatabase(join(dir, DATABASE));
  store = new CaseStore(db);
});
afterEach(() => {
  db.close();
  site.close();
  rmSync(dir, { recursive: true, force: true });
});

const FORWARDED: Partial<PretendMail> = {
  subject: "Fwd: Your parcel",
  text: "Is this real?\n\n---------- Forwarded message ---------\nFrom: Post <post@bad-post.top>\n\nPay your fee: https://bad-post.top/fee?for=ada",
  // Where a scammer would like the answer to go.
  reply_to: ["eve@evil.example"],
  attachments: [
    { attachment_id: "f1", filename: "label.pdf", content_type: "application/pdf", size: 900 },
  ],
};

/** The visit that an email led to. */
async function visitOf(mail: Partial<PretendMail>): Promise<CaseId> {
  post.arrives(us, mail);
  await knock();
  await settled(() => {
    expect(store.casesByStatus("queued")).toHaveLength(1);
  });
  const [found] = store.casesByStatus("queued");
  if (!found) throw new Error("No visit");
  return found.id;
}

/** Ends a visit as if its Double had come back, and has everyone told. */
async function over(id: CaseId): Promise<void> {
  store.moveCase(id, "running");
  store.moveCase(id, "analysing");
  const summary = "It asked for a card at bad-post.top.";
  const seen = { kind: "wants_card", state: "warning", source: "the film", stepId: null } as const;
  const signal = store.addSignal({ ...seen, caseId: id, summary });
  const claims = [{ text: summary, evidence: [signal.id] }];
  store.saveVerdict({
    ...{ caseId: id, outcome: "scam", headline: "It wanted your card.", claims },
    turningPoint: null,
  });
  store.moveCase(id, "ready");
  await knock();
}

test("a forwarded scam gets a Double, and only its sender gets the answer", async () => {
  const id = await visitOf(FORWARDED);
  expect(store.getCase(id)).toMatchObject({ url: "https://bad-post.top/fee?for=ada" });
  expect(store.getCase(id).message).toMatch(/^-- Forwarded|^---------- Forwarded/);
  expect(post.answers).toEqual([]);
  await over(id);
  await settled(() => {
    expect(post.answers).toHaveLength(1);
  });
  const [answer] = post.answers;
  expect(answer?.to).toEqual(["ada@example.org"]);
  expect(answer?.text).toContain("This is a scam.");
  expect(answer?.text).toContain("label (pdf). We didn’t open it");
  // Nothing in our answer leads to the trap, neither as words nor as a link.
  for (const words of [answer?.text, answer?.html]) expect(words).not.toContain("bad-post.top");

  const film = /https:\/\/stunt\.example\.net\/s\/([\w-]{22})/.exec(answer?.text ?? "")?.[1] ?? "";
  const shown = await site.app.request(`/api/shared/${film}`);
  expect(SharedVisit.parse(await shown.json()).verdict?.outcome).toBe("scam");
  // The email itself is no longer with the mail service.
  await settled(() => {
    expect([...post.mails.values()].filter(({ labels }) => !labels.includes("sent"))).toEqual([]);
  });
});

test("forged senders cannot trigger replies to someone else", async () => {
  const forged: Partial<PretendMail>[] = [
    { authentication_results: {} },
    { authentication_results: { dkim: "pass", dkim_domain: "evil.example", dmarc: "fail" } },
    { from: '"ada@example.org" <ada@example.org>, eve@evil.example' },
    { headers: { "Auto-Submitted": "auto-replied" } },
    { to: ["ada@example.org", `x${us}`] },
  ];
  for (const more of forged) post.arrives(us, { ...FORWARDED, ...more });
  await knock();
  await settled(() => {
    expect(post.mails.size).toBe(0);
  });
  expect(post.answers).toEqual([]);
  expect(store.casesByStatus("queued")).toEqual([]);
});

test("forwarded messages follow the same deletion rules as other cases", async () => {
  const id = await visitOf(FORWARDED);
  await over(id);
  await settled(() => {
    expect(post.answers).toHaveLength(1);
  });
  const answer = [...post.mails.values()].find(({ labels }) => labels.includes("sent"));
  const about = { subject: "Re: Fwd: Your parcel", in_reply_to: answer?.message_id };
  // Somebody else who got hold of our answer can’t delete it.
  const eve = {
    from: "eve@evil.example",
    authentication_results: { dmarc: "pass" },
  };
  post.arrives(us, { ...about, ...eve, text: "Delete", extracted_text: "Delete" });
  await knock();
  await settled(() => {
    expect(post.answers).toHaveLength(2);
  });
  expect(store.getCase(id).status).toBe("ready");

  post.arrives(us, { ...about, text: "Delete it", extracted_text: "Delete it" });
  await knock();
  await settled(() => {
    expect(post.answers.at(-1)?.text).toContain("It’s gone.");
  });
  expect(() => store.getCase(id)).toThrow();
  // Who wrote to us is not written down anywhere, not even while the visit was there.
  const kept = db.prepare("SELECT * FROM mails").all();
  expect(kept.every((row) => row["case_id"] === null)).toBe(true);
});

test("its sender’s address isn’t kept, and the visit moves into their account", async () => {
  const id = await visitOf(FORWARDED);
  const row = db.prepare("SELECT * FROM cases WHERE id = ?").get(id);
  expect(JSON.stringify(row)).not.toContain("example.org");
  const accounts = new Accounts(db);
  const person = { id: "user_1", email: "Ada@example.org", session: null };
  accounts.enter(person, [String(row?.["visitor"])]);
  await over(id);
  await settled(() => {
    expect(post.answers).toHaveLength(1);
  });
  // From now on, what is forwarded from this address belongs to the account at once.
  const next = await visitOf({ ...FORWARDED, text: "Pay at https://other-post.top/" });
  expect(store.isBy(next, accounts.withEmail("ada@example.org"))).toBe(true);
});

test("one Double at a time, and the next email waits for its turn", async () => {
  const first = await visitOf(FORWARDED);
  post.arrives(us, { ...FORWARDED, text: "And this? https://second-trap.top/" });
  await knock();
  expect(store.casesByStatus("queued")).toHaveLength(1);
  await over(first);
  await settled(() => {
    expect(store.casesByStatus("queued")).toHaveLength(1);
  });
  expect(store.casesByStatus("queued")[0]?.url).toBe("https://second-trap.top/");
});

test("reads a screenshot when there is no link in the words", async () => {
  const png = Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", "size"),
    chunk("tEXt", "taken at home"),
    chunk("IDAT", "picture"),
    chunk("IEND", ""),
  ]);
  post.pictures.set("/p1", png);
  const file = { attachment_id: "p1", filename: "shot.png", content_type: "image/png" };
  const id = await visitOf({ text: "", attachments: [{ ...file, size: png.length }] });
  expect(store.getCase(id).url).toBe("https://bad-post.top/fee");
  expect(Buffer.from(read[0] ?? []).toString("latin1")).toContain("picture");
  expect(Buffer.from(read[0] ?? []).toString("latin1")).not.toContain("home");
});
const chunk = (name: string, data: string): Buffer => {
  const size = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  return Buffer.concat([size, Buffer.from(name + data, "latin1"), Buffer.alloc(4)]);
};

test("says why when there is nothing to open", async () => {
  post.arrives(us, { text: "Call me on 0800 123", attachments: [] });
  post.arrives(us, { text: "Look: http://192.168.1.1/admin" });
  await knock();
  await settled(() => {
    expect(post.answers).toHaveLength(2);
  });
  expect(post.answers.map(({ text }) => text.split("\n")[0])).toEqual([
    "There’s no link in that.",
    "We can’t send a Double for that.",
  ]);
});

test("the address is on the site, and a new email knocks on our door", async () => {
  await vi.waitFor(async () => {
    expect(await (await site.app.request("/api/mail")).json()).toEqual({ address: us });
  });
  expect(post.webhooks).toMatchObject([{ url: `${SITE}/api/mail`, inbox_ids: [us] }]);
});
