import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, test } from "vitest";
import { makePersona } from "../personas/persona.ts";
import { CaseStore, IllegalMoveError, NotFoundError } from "./case-store.ts";
import { loadMigrations, migrate, openDatabase, schemaVersion } from "./database.ts";
import { EvidenceFiles } from "./evidence-files.ts";
import { newCaseId, newStepId } from "./ids.ts";

let dir: string;
let db: DatabaseSync;
let store: CaseStore;
let clock = 1000;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "stunt-double-"));
  db = openDatabase(":memory:");
  clock = 1000;
  store = new CaseStore(db, () => clock++);
});
afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

const persona = makePersona({ country: "GB", emailDomain: "example.com" });
const double = { name: "double-1", templateVersion: "v1", persona };
const step = {
  at: 0,
  note: "Opened the page",
  action: "open",
  pageUrl: "https://parcel.example",
  pageTitle: "Parcel",
  requested: ["card_number" as const],
  handedOver: [],
  speaksToAi: false,
  blockedBy: null,
  target: { label: "Pay £1.99", box: { x: 1, y: 2, width: 30, height: 40 }, typed: null },
};

test("a new case is received and its journey is recorded", () => {
  const { id } = store.createCase({ url: "https://parcel.example", message: "Pay £1.99" });
  store.moveCase(id, "checking");
  store.moveCase(id, "queued");
  expect(store.getCase(id)).toMatchObject({ status: "queued", message: "Pay £1.99" });
  expect(store.caseHistory(id).map((h) => h.to)).toEqual(["received", "checking", "queued"]);
});

test("an illegal move is refused and changes nothing", () => {
  const { id } = store.createCase({ url: "https://parcel.example" });
  expect(() => store.moveCase(id, "ready")).toThrow(IllegalMoveError);
  expect(store.getCase(id).status).toBe("received");
  expect(store.caseHistory(id)).toHaveLength(1);
});

test("a missing case is reported as missing", () => {
  expect(() => store.getCase(newCaseId())).toThrow(NotFoundError);
});

test("runs, steps and evidence stay in order and belong to their case", () => {
  const { id } = store.createCase({ url: "https://parcel.example" });
  const run = store.startRun(id, double);
  const first = store.addStep({ ...step, runId: run.id });
  const second = store.addStep({ ...step, runId: run.id, at: 900 });
  expect([first.index, second.index]).toEqual([0, 1]);
  store.addEvidence({
    runId: run.id,
    stepId: first.id,
    kind: "screenshot",
    sha256: "a".repeat(64),
    mediaType: "image/png",
    bytes: 10,
    at: 5,
  });
  expect(store.evidence(run.id)).toHaveLength(1);
  expect(store.getRun(run.id).persona).toEqual(persona);
  expect(store.startRun(id, double).attempt).toBe(2);
});

test("the first reason a run stopped is kept", () => {
  const { id } = store.createCase({ url: "https://parcel.example" });
  const run = store.startRun(id, double);
  store.finishRun(run.id, "captcha");
  expect(store.finishRun(run.id, "internal_error").stopReason).toBe("captcha");
  expect(store.unfinishedRuns()).toEqual([]);
});

test("a verdict needs evidence, and the evidence must be from the same case", () => {
  const { id } = store.createCase({ url: "https://parcel.example" });
  const run = store.startRun(id, double);
  const { id: stepId } = store.addStep({ ...step, runId: run.id });
  const verdict = { caseId: id, outcome: "scam" as const, headline: "Scam", turningPoint: stepId };
  const claim = (evidence: (typeof stepId)[]) => [{ text: "It asked for a card", evidence }];

  expect(() => store.saveVerdict({ ...verdict, claims: claim([]) })).toThrow();
  expect(() => store.saveVerdict({ ...verdict, claims: claim([newStepId()]) })).toThrow(
    /not in this case/,
  );
  expect(store.verdict(id)).toBeNull();
  store.saveVerdict({ ...verdict, claims: claim([stepId]) });
  expect(store.verdict(id)?.claims[0]?.evidence).toEqual([stepId]);
});

test("deleting a case removes everything recorded about it", () => {
  const { id } = store.createCase({ url: "https://parcel.example" });
  const run = store.startRun(id, double);
  store.addStep({ ...step, runId: run.id });
  store.deleteCase(id);
  for (const table of ["cases", "case_history", "runs", "steps", "evidence", "signals", "verdicts"])
    expect(db.prepare(`SELECT count(*) AS n FROM ${table}`).get()).toEqual({ n: 0 });
});

test("migrations build an empty database and upgrade the previous version", () => {
  const all = loadMigrations();
  expect(all.map((m) => m.version)).toEqual(all.map((_, i) => i + 1));
  const fresh = new DatabaseSync(":memory:");
  migrate(fresh, all.slice(0, -1));
  migrate(fresh, all);
  migrate(fresh, all);
  expect(schemaVersion(fresh)).toBe(all.length);
  fresh.close();
});

test("a failed migration leaves the last good version", () => {
  const fresh = new DatabaseSync(":memory:");
  const good = { version: 1, sql: "CREATE TABLE a (x) STRICT" };
  const fine = { version: 1, sql: "CREATE TABLE a (x INTEGER) STRICT" };
  const bad = { version: 2, sql: "CREATE TABLE b (x INTEGER) STRICT; NOT SQL;" };
  expect(() => migrate(fresh, [good])).toThrow();
  expect(() => migrate(fresh, [fine, bad])).toThrow();
  expect(schemaVersion(fresh)).toBe(1);
  expect(fresh.prepare("SELECT name FROM sqlite_master WHERE name = 'b'").get()).toBeUndefined();
  fresh.close();
});

test("a database from newer code is refused", () => {
  const fresh = new DatabaseSync(":memory:");
  fresh.exec("PRAGMA user_version = 999");
  expect(() => migrate(fresh, loadMigrations())).toThrow(/newer than this code/);
  fresh.close();
});

test("older code still opens a database that newer code only added to", () => {
  const fresh = new DatabaseSync(":memory:");
  const now = loadMigrations();
  const latest = now.at(-1)!.version;
  migrate(fresh, [
    ...now,
    { version: latest + 1, sql: "ALTER TABLE cases ADD COLUMN later TEXT;" },
  ]);
  migrate(fresh, now);
  expect(schemaVersion(fresh)).toBe(latest + 1);
  const sql = "-- breaks older code\nALTER TABLE cases RENAME COLUMN url TO link;";
  migrate(fresh, [...now, { version: latest + 1, sql: "" }, { version: latest + 2, sql }]);
  expect(() => migrate(fresh, now)).toThrow(/newer than this code/);
  fresh.close();
});

test("evidence files are stored once and checked when read", async () => {
  const files = new EvidenceFiles(dir);
  const content = Buffer.from("a screenshot");
  const { sha256 } = await files.put(content);
  expect((await files.put(content)).sha256).toBe(sha256);
  expect(await files.get(sha256)).toEqual(content);
  writeFileSync(files.path(sha256), "tampered");
  await expect(files.get(sha256)).rejects.toThrow(/no longer matches/);
  expect(() => files.path("../../etc/passwd")).toThrow();
});
