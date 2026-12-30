import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RANGE_SITES } from "@stunt-double/range";
import { CaseView, Overview, type RunReport } from "@stunt-double/shared";
import { afterAll, beforeEach, expect, test } from "vitest";
import { simpleVisitor } from "../agent/habits.ts";
import { PaperDouble } from "../agent/training.ts";
import { assemble, type Parts, type StuntDouble } from "../assemble.ts";
import type { FilmingDouble } from "../doubles/doubles.ts";
import { createLog } from "../log.ts";
import { plainVerdict } from "../verdict/rules.ts";
import { type Facts, whatIsWrong } from "./alerts.ts";
import { ownerKey } from "./owner.ts";

const report = (more: Partial<RunReport> = {}): RunReport => ({
  case: "case_0000000000000000000000",
  run: "run_0000000000000000000000",
  attempt: 1,
  practice: false,
  startedAt: 0,
  ended: "goal_reached",
  failed: false,
  outcome: "scam",
  steps: 3,
  ready: 1,
  visit: 1,
  cleanUp: 1,
  modelCalls: 0,
  costUsd: 0,
  ...more,
});
const DAY = 24 * 60 * 60_000;
const wrong = (more: Partial<Facts>) =>
  whatIsWrong({
    runs: [report()],
    leftOver: 0,
    spentUsd: 0,
    capUsd: 4,
    lastCalls: [],
    lastBackup: null,
    passesEndAt: null,
    now: 0,
    ...more,
  }).map(({ kind }) => kind);

test("it asks for attention when it should, and not before", () => {
  const lost = report({ ended: "double_lost", failed: true });
  const calledOff = report({ ended: "cancelled", outcome: null });
  expect(wrong({})).toEqual([]);
  expect(wrong({ runs: [] })).toEqual([]);
  expect(wrong({ runs: [lost, lost, report()] })).toEqual([]);
  expect(wrong({ runs: [lost, calledOff, lost, lost] })).toEqual(["failing"]);
  expect(wrong({ runs: [report(), lost, report(), lost, report(), lost] })).toEqual(["failing"]);
  expect(wrong({ leftOver: 1 })).toEqual(["left_over"]);
  expect(wrong({ spentUsd: 3 })).toEqual([]);
  expect(wrong({ spentUsd: 3.2 })).toEqual(["spending"]);
  expect(wrong({ spentUsd: 4 })).toEqual(["spending"]);
  expect(wrong({ lastCalls: ["failed", "failed", "answered"] })).toEqual([]);
  expect(wrong({ lastCalls: ["failed", "failed", "failed"] })).toEqual(["no_model"]);
  expect(wrong({ passesEndAt: 30 * DAY })).toEqual([]);
  expect(wrong({ passesEndAt: 5 * DAY })).toEqual(["passes"]);
  expect(wrong({ lastBackup: { at: 0, problem: null } })).toEqual([]);
  expect(wrong({ lastBackup: { at: 0, problem: "no answer" } })).toEqual(["backup"]);
  expect(wrong({ lastBackup: { at: -3 * DAY, problem: null } })).toEqual(["backup"]);
});

const parcel = RANGE_SITES.find(({ id }) => id === "parcel-fee");
if (!parcel) throw new Error("The parcel trap is gone");
class FilmingPaperDouble extends PaperDouble implements FilmingDouble {
  finish = () => Promise.resolve({ at: 0, events: [], recordings: [] });
  recording = () => Promise.reject(new Error("There is no film"));
}

const folder = mkdtempSync(join(tmpdir(), "stunt-double-watch-"));
let home = 0;
let dataDir: string;
let lines: string[];
let told: string[];
beforeEach(() => {
  dataDir = join(folder, String((home += 1)));
  lines = [];
  told = [];
});
const running: StuntDouble[] = [];
afterAll(() => {
  for (const one of running) one.close();
  rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
});

async function open(parts: Partial<Parts> = {}): Promise<StuntDouble> {
  const made = assemble({
    dataDir,
    doubles: {
      template: () => Promise.resolve("template"),
      copy: () => Promise.resolve(),
      wake: () => Promise.resolve(new FilmingPaperDouble(parcel as NonNullable<typeof parcel>)),
      list: () => Promise.resolve([]),
      destroy: () => Promise.resolve(),
    },
    atOnce: 1,
    emailDomain: "example.com",
    dailyBudgetUsd: 4,
    limits: { perHour: 100, sitePerHour: 100 },
    runLimits: { steps: 25, seconds: 20 },
    log: createLog("debug", (line) => lines.push(line)),
    decideFor: () => simpleVisitor(),
    judge: (facts) => Promise.resolve(plainVerdict(facts)),
    lookUp: () => Promise.resolve([]),
    tell: (text) => {
      told.push(text);
      return Promise.resolve();
    },
    ...parts,
  });
  running.push(made);
  await made.start();
  return made;
}

const MESSAGE =
  "Hi Wilhelmina, your parcel is stuck in Snodland. Pay at https://parcel-stuck.top/pay?to=wilhelmina or call 07700 900123";
const json = { "content-type": "application/json" };
/** Sends a Double and waits until the log says that it is over. */
async function visit({ app }: StuntDouble): Promise<CaseView> {
  const reply = await app.request("/api/cases", {
    method: "POST",
    headers: json,
    body: JSON.stringify({ text: MESSAGE }),
  });
  const { id } = (await reply.json()) as CaseView;
  await expect
    .poll(() => lines.some((line) => line.includes(`Visit over case=${id}`)), { timeout: 5000 })
    .toBe(true);
  const cookie = (reply.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
  return CaseView.parse(
    await (await app.request(`/api/cases/${id}`, { headers: { cookie } })).json(),
  );
}

test("logs explain a visit without a word from the message, the page or the made-up person", async () => {
  const stuntDouble = await open({
    decideFor: () => {
      const decide = simpleVisitor();
      return async (look, signal) => {
        const decision = await decide(look, signal);
        if (look.page.text.includes("Your card will be charged"))
          throw new Error(
            `Could not read "Your card will be charged £1.99" at ${look.page.url} for ada.lovelace@example.com, card 4111 1111 1111 1111: {"type":"invalid_request_error"}`,
          );
        return decision;
      };
    },
  });
  const { id, runs } = await visit(stuntDouble);
  const said = lines.join("");
  // What is needed to explain it…
  expect(said).toMatch(new RegExp(`ERROR Visit over case=${id} run=run_\\S+ attempt=1`));
  expect(said).toMatch(/ended=internal_error .*steps=\d+ ready=\d+ visit=\d+ cleanUp=\d+/);
  expect(said).toContain('"invalid_request_error"');
  // …and nothing else.
  expect(said).not.toMatch(/wilhelmina|snodland|parcel|07700|lovelace|4111|charged|1\.99/i);
  expect(said).not.toMatch(/https?:|\.top|\.example/);
  const persona = runs[0]?.persona;
  if (!persona) throw new Error("Nobody made the visit");
  const { firstName, lastName, email, phone, street, postcode, username, password, card } = persona;
  for (const secret of [firstName, lastName, email, phone, street, postcode, username, password])
    expect(said).not.toContain(secret);
  expect(said).not.toContain(card.number);
});

test("the owner’s page is only for the owner", async () => {
  const { app } = await open();
  const enter = (key: string) =>
    app.request("/api/owner/enter", {
      method: "POST",
      headers: json,
      body: JSON.stringify({ key }),
    });
  expect((await app.request("/api/owner")).status).toBe(401);
  expect((await enter("nope")).status).toBe(403);
  expect((await enter("nope")).headers.get("set-cookie")).toBeNull();
  const key = ownerKey(join(dataDir, "owner-key"));
  const inside = await enter(key);
  const cookie = (inside.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
  expect(cookie).not.toContain(key);
  expect(Overview.parse(await inside.json())).toMatchObject({ paused: false, alerts: [] });

  const pause = (paused: boolean, headers: Record<string, string>) =>
    app.request("/api/owner/pause", {
      method: "POST",
      headers: { ...json, ...headers },
      body: JSON.stringify({ paused }),
    });
  expect((await pause(true, {})).status).toBe(401);
  expect((await pause(true, { cookie })).status).toBe(200);
  expect(existsSync(join(dataDir, "paused"))).toBe(true);
  expect((await pause(false, { cookie })).status).toBe(200);
  expect(existsSync(join(dataDir, "paused"))).toBe(false);
});

test("the owner is told once when visits keep failing", async () => {
  const stuntDouble = await open({
    doubles: {
      template: () => Promise.resolve("template"),
      copy: () => Promise.reject(new Error("Fly is full")),
      wake: () => Promise.reject(new Error("not reached")),
      list: () => Promise.resolve([]),
      destroy: () => Promise.resolve(),
    },
  });
  for (let n = 0; n < 5; n += 1) await visit(stuntDouble);
  expect(told).toHaveLength(1);
  expect(told[0]).toContain("visits failed because of us");
  expect(lines.filter((line) => line.includes("Fly is full"))).toHaveLength(5);
});
