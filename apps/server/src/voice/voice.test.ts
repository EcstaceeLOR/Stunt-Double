import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RANGE_SITES } from "@stunt-double/range";
import { type CaseId, RequestedItem } from "@stunt-double/shared";
import { narrate } from "@stunt-double/shared/narration";
import { ITEM_NAMES } from "@stunt-double/shared/words";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createLog } from "../log.ts";
import { record } from "../signals/practice-visit.ts";
import { CaseStore } from "../store/case-store.ts";
import { openDatabase } from "../store/database.ts";
import { EvidenceFiles } from "../store/evidence-files.ts";
import { plainVerdict } from "../verdict/rules.ts";
import type { Speak } from "./deepgram.ts";
import { Voices } from "./voices.ts";

test.each(RANGE_SITES.map(({ id }) => id))(
  "%s: every line has something to say, and only what the record shows",
  async (id) => {
    const run = await record(id);
    const verdict = plainVerdict({ visit: run, signals: [], official: null });
    const lines = narrate({ run, verdict });
    expect(lines).toHaveLength(run.steps.length);
    const shown = new Set<string>();
    for (const [n, step] of run.steps.entries()) {
      const line = lines[n] ?? "";
      expect(line).toMatch(/[.!?]$/);
      for (const item of [...step.requested, ...step.handedOver]) shown.add(item);
      // The last line repeats the verdict, which has checks of its own.
      if (n === run.steps.length - 1) continue;
      for (const item of RequestedItem.options)
        if (line.includes(`${ITEM_NAMES[item]}.`)) expect(shown).toContain(item);
      expect(line).not.toMatch(/scam|suspicious/i);
    }
  },
);

test("no address is ever read out", async () => {
  const run = await record("parcel-fee");
  const steps = run.steps.map((step) => ({
    ...step,
    note: "It went on to https://pay.evil-parcel.top/x?id=1.",
    target: null,
    requested: [],
    handedOver: [],
  }));
  const lines = narrate({ run: { ...run, steps }, verdict: null });
  expect(new Set(lines)).toEqual(new Set(["It went on to that site."]));
});

const dir = mkdtempSync(join(tmpdir(), "stunt-double-voice-"));
const files = new EvidenceFiles(join(dir, "evidence"));
let store: CaseStore;
let id: CaseId;
let said: string[];
let speak: Speak;
const voices = () =>
  new Voices({
    store,
    files,
    speak: (line) => speak(line),
    log: createLog("error", () => undefined),
  });

beforeEach(async () => {
  store = new CaseStore(openDatabase(":memory:"));
  said = [];
  speak = (line) => {
    said.push(line);
    return Promise.resolve(new Uint8Array([0xff, 0xfb, 0x90, 0, said.length]));
  };
  const visit = await record("parcel-fee");
  id = store.createCase({ url: "https://parcel.example.net/pay" }).id;
  const run = store.startRun(id, {
    name: "double-run-0000000000000000",
    templateVersion: "t",
    persona: visit.persona,
  });
  for (const { id: _, index: __, ...step } of visit.steps)
    store.addStep({ ...step, runId: run.id });
  store.finishRun(run.id, "goal_reached");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const judge = () => {
  const [run] = store.runs(id);
  const [step] = run ? store.steps(run.id) : [];
  if (!step) throw new Error("There is no visit");
  store.saveVerdict({
    caseId: id,
    outcome: "scam",
    headline: "It wanted a card.",
    claims: [{ text: "It wanted a card.", evidence: [step.id] }],
    turningPoint: step.id,
  });
};

test("a film gets its voice once, however many people ask", async () => {
  const one = voices();
  expect(await one.of(id)).toEqual([]);
  expect(said).toEqual([]);
  judge();
  const [clips, same] = await Promise.all([one.of(id), one.of(id)]);
  expect(same).toEqual(clips);
  expect(clips.map((clip) => clip.said).sort()).toEqual([...said].sort());
  // Also after a restart.
  expect((await voices().of(id)).map((clip) => clip.id)).toEqual(clips.map((clip) => clip.id));
  expect(said).toHaveLength(clips.length);
  const [first] = clips;
  if (!first) throw new Error("There is no clip");
  const { sha256 } = store.getEvidence(first.id);
  expect((await files.get(sha256)).subarray(0, 2)).toEqual(Buffer.from([0xff, 0xfb]));
});

test("without a voice that works the film stays silent, and nobody keeps trying", async () => {
  judge();
  let tries = 0;
  speak = () => {
    tries += 1;
    return tries < 3
      ? Promise.resolve(new Uint8Array([0xff, 0xfb]))
      : Promise.reject(new Error("no credit"));
  };
  const one = voices();
  expect(await one.of(id)).toEqual([]);
  const after = tries;
  expect(await one.of(id)).toEqual([]);
  expect(tries).toBe(after);
  const [run] = store.runs(id);
  expect(run && store.evidence(run.id)).toEqual([]);
  speak = () => Promise.resolve(new TextEncoder().encode("<html>Not a voice</html>"));
  expect(await voices().of(id)).toEqual([]);
});
