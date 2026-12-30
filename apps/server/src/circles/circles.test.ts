import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Circle, CircleVisit, Invitation, MOST_MEMBERS } from "@stunt-double/shared/circle";
import { afterEach, beforeEach, expect, test } from "vitest";
import { z } from "zod";
import { Accounts } from "../accounts/accounts.ts";
import { assemble, type StuntDouble } from "../assemble.ts";
import { CaseStore } from "../store/case-store.ts";
import { DATABASE, openDatabase } from "../store/database.ts";
import { Circles } from "./circles.ts";

const quiet = () => undefined;
const log = { debug: quiet, info: quiet, warn: quiet, error: quiet };
const never = () => Promise.reject(new Error("Nobody asks"));

let dir: string;
let site: StuntDouble;
let db: ReturnType<typeof openDatabase>;
let store: CaseStore;
let accounts: Accounts;
let rung: string[];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "stunt-double-circles-"));
  rung = [];
  const push = (endpoint: string) => {
    rung.push(endpoint);
    return Promise.resolve("sent" as const);
  };
  site = assemble({
    dataDir: dir,
    doubles: {
      template: () => Promise.resolve("v1"),
      copy: never,
      wake: never,
      list: () => Promise.resolve([]),
      destroy: () => Promise.resolve(),
    },
    atOnce: 1,
    emailDomain: "example.com",
    dailyBudgetUsd: 1,
    runLimits: { steps: 5, seconds: 10 },
    log,
    push,
    decideFor: () => never,
    judge: never,
    lookUp: () => Promise.resolve([]),
    signIn: { start: () => "", finish: never, leave: () => "" },
  });
  // The same database from the side, to put people and visits into it.
  db = openDatabase(join(dir, DATABASE));
  store = new CaseStore(db);
  accounts = new Accounts(db);
});
afterEach(() => {
  db.close();
  site.close();
  rmSync(dir, { recursive: true, force: true });
});

const Made = z.object({ id: z.string() });

class Person {
  readonly name: string;
  readonly cookie: string;
  readonly account: string;
  constructor(name: string) {
    this.name = name;
    const email = `${name.toLowerCase()}@example.com`;
    this.cookie = accounts.enter({ id: `user_${name}`, email, session: null }, null);
    this.account = accounts.of(this.cookie)?.id ?? "";
  }
  ask(method: string, path: string, body?: object): Promise<Response> {
    return Promise.resolve(
      site.app.request(`/api${path}`, {
        method,
        headers: { cookie: `session=${this.cookie}`, "content-type": "application/json" },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
    );
  }
  async status(method: string, path: string, body?: object): Promise<number> {
    return (await this.ask(method, path, body)).status;
  }
  async circles(): Promise<Circle[]> {
    return z.array(Circle).parse(await (await this.ask("GET", "/circles")).json());
  }
  /** A visit of theirs that is over, with a message of its own. */
  visited(outcome: "scam" | "could_not_tell" = "scam"): string {
    const message = `Dear ${this.name}, pay at https://bad.top/`;
    const visitor = { id: this.account, network: "n" };
    const { id } = store.createCase({ url: "https://bad.top/", message, visitor });
    for (const status of ["checking", "queued", "running", "analysing"] as const)
      store.moveCase(id, status);
    const verdict = { outcome, headline: "It wanted your card.", claims: [], turningPoint: null };
    store.saveVerdict({ caseId: id, ...verdict });
    store.moveCase(id, "ready");
    return id;
  }
}

/** Ada looks after a circle that Ben is in as well. */
async function family(): Promise<{ ada: Person; ben: Person; id: string }> {
  const [ada, ben] = [new Person("Ada"), new Person("Ben")];
  const made = await ada.ask("POST", "/circles", { name: "Family", as: "Ada" });
  const { id } = Made.parse(await made.json());
  await joinWith(ada, id, ben);
  return { ada, ben, id };
}
async function joinWith(keeper: Person, id: string, who: Person): Promise<number> {
  const invitation = await keeper.ask("POST", `/circles/${id}/invitation`);
  const { code } = z.object({ code: z.string() }).parse(await invitation.json());
  return who.status("POST", `/circles/invitations/${code}`, { as: who.name });
}
const showing = (id: string, more = {}) => ({ case: id, asks: false, withMessage: false, ...more });

test("a member sees only what others chose to share", async () => {
  const { ada, ben, id } = await family();
  const [shown, secret] = [ada.visited(), ada.visited()];
  const reply = await ada.ask("POST", `/circles/${id}/visits`, showing(shown, { asks: true }));
  const visit = Made.parse(await reply.json()).id;

  const [circle] = await ben.circles();
  expect(circle?.visits).toHaveLength(1);
  expect(circle?.visits[0]).toMatchObject({ id: visit, from: "Ada", asks: true, outcome: "scam" });
  const seen = await (await ben.ask("GET", `/circles/visits/${visit}`)).text();
  const found = CircleVisit.parse(JSON.parse(seen));
  expect(found).toMatchObject({ circle: "Family", from: "Ada", message: null });
  // Neither the message, nor the address, nor who she is to us.
  for (const hidden of ["Dear Ada", "bad.top", "ada@example.com", ada.account])
    expect(seen).not.toContain(hidden);
  for (const one of [shown, secret]) expect(await ben.status("GET", `/cases/${one}`)).toBe(404);
  // Nobody can show what isn’t theirs.
  expect(await ben.status("POST", `/circles/${id}/visits`, showing(secret))).toBe(404);
});

test("nothing in a circle exists for somebody who isn’t in it", async () => {
  const { ada, id } = await family();
  const eve = new Person("Eve");
  const reply = await ada.ask("POST", `/circles/${id}/visits`, showing(ada.visited()));
  const visit = Made.parse(await reply.json()).id;
  const [circle] = await ada.circles();
  const member = circle?.members[0]?.id ?? "";
  expect(await eve.circles()).toEqual([]);
  for (const [method, path, body] of [
    ["GET", `/circles/visits/${visit}`],
    ["GET", `/circles/visits/${visit}/voice`],
    ["DELETE", `/circles/visits/${visit}`],
    ["POST", `/circles/visits/${visit}/answers`, { text: "Hello" }],
    ["POST", `/circles/${id}/invitation`],
    ["DELETE", `/circles/${id}/invitation`],
    ["POST", `/circles/${id}/alerts`, { on: true }],
    ["DELETE", `/circles/${id}/members/${member}`],
    ["POST", `/circles/${id}/visits`, showing(eve.visited())],
    ["POST", "/circles/invitations/made-up", { as: "Eve" }],
  ] as const)
    expect([path, await eve.status(method, path, body)]).toEqual([path, 404]);
  // And without an account there are no circles at all.
  expect((await site.app.request("/api/circles")).status).toBe(401);
});

test("alerts are off until the person being protected agrees, and nobody else can agree for them", async () => {
  const { ada, ben, id } = await family();
  const circles = new Circles({ db, push: () => Promise.resolve("sent"), log });
  circles.scamFound(ben.visited() as never);
  expect((await ada.circles())[0]?.visits).toEqual([]);

  await ada.status("POST", `/circles/${id}/alerts`, { on: true });
  circles.scamFound(ben.visited() as never);
  expect((await ada.circles())[0]?.visits).toEqual([]);

  await ben.status("POST", `/circles/${id}/alerts`, { on: true });
  const scam = ben.visited();
  circles.scamFound(scam as never);
  circles.scamFound(scam as never);
  expect((await ada.circles())[0]?.visits).toMatchObject([{ from: "Ben", asks: false }]);
});

test("only the person who looks after a circle lets people in and takes them out", async () => {
  const { ada, ben, id } = await family();
  expect(await ben.status("POST", `/circles/${id}/invitation`)).toBe(409);
  const people = (await ben.circles())[0]?.members ?? [];
  expect(people.map(({ name, you }) => [name, you])).toEqual([
    ["Ada", false],
    ["Ben", true],
  ]);
  expect(await ben.status("DELETE", `/circles/${id}/members/${people[0]?.id ?? ""}`)).toBe(409);

  await ben.ask("POST", `/circles/${id}/visits`, showing(ben.visited()));
  const last = await ada.ask("POST", `/circles/${id}/invitation`);
  const { code } = z.object({ code: z.string() }).parse(await last.json());
  expect(await ada.status("DELETE", `/circles/${id}/members/${people[1]?.id ?? ""}`)).toBe(204);
  expect(await ben.circles()).toEqual([]);
  // What he showed went with him, and he can’t come back through an invitation he may have seen.
  expect((await ada.circles())[0]?.visits).toEqual([]);
  expect(await ben.status("POST", `/circles/invitations/${code}`, { as: "Ben" })).toBe(404);
});

test("anyone can leave, and the one who has been there the longest takes over", async () => {
  const { ada, ben, id } = await family();
  const me = (await ada.circles())[0]?.members[0]?.id ?? "";
  expect(await ada.status("DELETE", `/circles/${id}/members/${me}`)).toBe(204);
  expect((await ben.circles())[0]?.keeper).toBe(true);
  // With the last account, the circle goes too.
  expect(await ben.status("DELETE", "/account")).toBe(200);
  expect(db.prepare("SELECT count(*) AS n FROM circles").get()?.["n"]).toBe(0);
});

test("an invitation says who is there, works for a few people, and can be switched off", async () => {
  const { ada, id } = await family();
  const reply = await ada.ask("POST", `/circles/${id}/invitation`);
  const { code } = z.object({ code: z.string() }).parse(await reply.json());
  const cleo = new Person("Cleo");
  const seen = await cleo.ask("GET", `/circles/invitations/${code}`);
  expect(Invitation.parse(await seen.json())).toEqual({
    circle: "Family",
    members: ["Ada", "Ben"],
    joined: false,
  });
  expect(JSON.stringify(db.prepare("SELECT * FROM circle_invites").all())).not.toContain(code);
  for (let n = 2; n < MOST_MEMBERS; n++)
    expect(
      await new Person(`P${n}`).status("POST", `/circles/invitations/${code}`, { as: `P${n}` }),
    ).toBe(204);
  expect(await cleo.status("POST", `/circles/invitations/${code}`, { as: "Cleo" })).toBe(409);
  await ada.status("DELETE", `/circles/${id}/invitation`);
  expect(await cleo.status("GET", `/circles/invitations/${code}`)).toBe(404);
});

test("whoever asks for help is told about the answer, and a notification names no site", async () => {
  const { ada, ben, id } = await family();
  for (const who of [ada, ben])
    await who.ask("POST", "/circles/bell", {
      endpoint: `https://fcm.googleapis.com/${who.name}`,
    });
  const asks = showing(ada.visited(), { asks: true, withMessage: true });
  const reply = await ada.ask("POST", `/circles/${id}/visits`, asks);
  const visit = Made.parse(await reply.json()).id;
  expect(rung).toEqual(["https://fcm.googleapis.com/Ben"]);
  const news = await ben.ask("POST", "/notices");
  expect(await news.json()).toEqual({
    title: "Ada would like a second opinion.",
    body: "Open it to see the film.",
    url: `/circle/${visit}`,
  });
  // This time she wanted them to see the message.
  const seen = CircleVisit.parse(await (await ben.ask("GET", `/circles/visits/${visit}`)).json());
  expect(seen.message).toContain("Dear Ada");

  await ben.ask("POST", `/circles/visits/${visit}/answers`, { text: "Delete it!" });
  expect(await (await ada.ask("POST", "/notices")).json()).toMatchObject({
    title: "Ben has answered you.",
  });
  const back = CircleVisit.parse(await (await ada.ask("GET", `/circles/visits/${visit}`)).json());
  expect(back.answers).toMatchObject([{ from: "Ben", text: "Delete it!" }]);

  // Only she can take it down, and deleting the visit does that too.
  expect(await ben.status("DELETE", `/circles/visits/${visit}`)).toBe(409);
  expect(await ada.status("DELETE", `/cases/${asks.case}`)).toBe(204);
  expect(await ben.status("GET", `/circles/visits/${visit}`)).toBe(404);
});
