import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createLog } from "../log.ts";
import { makePersona } from "../personas/persona.ts";
import { record } from "../signals/practice-visit.ts";
import { CaseStore } from "../store/case-store.ts";
import { openDatabase } from "../store/database.ts";
import { EvidenceFiles } from "../store/evidence-files.ts";
import { analyse, type AnalyseOptions } from "./analyse.ts";

let dir: string;
let store: CaseStore;
let files: EvidenceFiles;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "stunt-double-verdict-"));
  store = new CaseStore(openDatabase(":memory:"));
  files = new EvidenceFiles(dir);
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

/** A case whose visit to a practice site is over and saved, waiting for its verdict. */
async function visited(site: string) {
  const { id } = store.createCase({ url: "https://parcel-redelivery.top/pay", message: "Pay" });
  for (const status of ["checking", "queued", "running", "analysing"] as const)
    store.moveCase(id, status);
  const persona = makePersona({ country: "GB", emailDomain: "example.com" });
  const run = store.startRun(id, { name: "d", templateVersion: "v", persona });
  const visit = await record(site);
  // The store gives each step an id and a place of its own.
  for (const step of visit.steps) store.addStep({ ...step, runId: run.id });
  for (const { at, ...page } of visit.pages)
    store.addEvidence({
      ...(await files.put(Buffer.from(JSON.stringify(page)))),
      runId: run.id,
      stepId: null,
      kind: "page_text",
      mediaType: "application/json",
      at,
    });
  store.finishRun(run.id, visit.reason ?? "goal_reached");
  return id;
}
const options = (changes: Partial<AnalyseOptions> = {}): AnalyseOptions => ({
  store,
  files,
  judge: () => Promise.reject(new Error("Claude is away")),
  lookUp: () =>
    Promise.resolve([
      { kind: "domain_age", state: "unknown", summary: "Not found", source: "x", stepId: null },
    ]),
  changed: () => undefined,
  log: createLog("error", () => undefined),
  ...changes,
});

test("a case gets a verdict from the facts when Claude is away", async () => {
  const id = await visited("parcel-fee");
  await analyse(id, options());
  expect(store.getCase(id).status).toBe("ready");
  const verdict = store.verdict(id);
  expect(verdict?.outcome).toBe("scam");
  expect(verdict?.claims.length).toBeGreaterThan(1);
  expect(store.signals(id).map(({ kind }) => kind)).toContain("domain_age");
});

test("judging again after a restart does not repeat the signs", async () => {
  const id = await visited("small-shop");
  const stopped = {
    changed: () => {
      throw new Error("Home stopped here");
    },
  };
  await expect(analyse(id, options(stopped))).rejects.toThrow("Home stopped");
  await analyse(id, options());
  expect(store.signals(id)).toHaveLength(1);
  expect(store.verdict(id)?.outcome).toBe("nothing_bad_this_time");
});
