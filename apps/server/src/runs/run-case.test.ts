import { RANGE_SITES } from "@stunt-double/range";
import type { CaseId } from "@stunt-double/shared";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach, expect, test } from "vitest";
import { simpleVisitor } from "../agent/habits.ts";
import { PaperDouble } from "../agent/training.ts";
import { type Decide, DoubleLostError } from "../agent/visit.ts";
import type { Doubles } from "../doubles/doubles.ts";
import { createLog } from "../log.ts";
import { ModelUnavailableError } from "../model/model-client.ts";
import { mainRun } from "../signals/main-run.ts";
import { CaseStore } from "../store/case-store.ts";
import { openDatabase } from "../store/database.ts";
import { EvidenceFiles } from "../store/evidence-files.ts";
import { runCase, type RunCaseOptions } from "./run-case.ts";
import { RunQueue } from "./run-queue.ts";

const parcel = RANGE_SITES.find((site) => site.id === "picks-its-visitors");
if (!parcel) throw new Error("The parcel practice site is missing");

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
const WEBM = Buffer.from([0x1a, 0x45, 0xdf, 0xa3]);

/** A practice Double that films, and that can be lost after a number of actions. */
class FilmingPaperDouble extends PaperDouble {
  readonly #lostAfter: number;
  #done = 0;
  constructor(lostAfter: number, hidden: boolean) {
    super(parcel as NonNullable<typeof parcel>, { hidden });
    this.#lostAfter = lostAfter;
  }
  override async visit() {
    return { ...(await super.visit()), screenshot: JPEG.toString("base64") };
  }
  override async act(...[action]: Parameters<PaperDouble["act"]>) {
    if (this.#done++ >= this.#lostAfter) throw new DoubleLostError("It is gone");
    return { ...(await super.act(action)), screenshot: JPEG.toString("base64") };
  }
  finish() {
    return Promise.resolve({
      at: 9000,
      events: [],
      recordings: [
        { file: "video-0.webm", at: 5 },
        { file: "video-1.webm", at: 700 },
      ],
    });
  }
  recording(file: string) {
    // The second one is not a video at all.
    return Promise.resolve(file === "video-0.webm" ? WEBM : Buffer.from("<script>"));
  }
}

const dir = mkdtempSync(join(tmpdir(), "stunt-double-run-"));
const files = new EvidenceFiles(dir);
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

/** Keeps count of its Doubles, the way Fly would. */
class PretendDoubles implements Doubles {
  readonly alive = new Set<string>();
  readonly made: string[] = [];
  most = 0;
  wakes = true;
  lostAfter = Infinity;
  /** How many visitors are shown an empty page before one gets to see the trap. */
  turnedAway = 0;

  template() {
    return Promise.resolve("puppet-1");
  }
  copy(name: string) {
    this.made.push(name);
    this.alive.add(name);
    this.most = Math.max(this.most, this.alive.size);
    return Promise.resolve();
  }
  wake() {
    if (!this.wakes) return Promise.reject(new DoubleLostError("It did not wake up"));
    return Promise.resolve(
      new FilmingPaperDouble(this.lostAfter, this.made.length <= this.turnedAway),
    );
  }
  list() {
    return Promise.resolve([...this.alive]);
  }
  destroy(name: string) {
    this.alive.delete(name);
    return Promise.resolve();
  }
}

let store: CaseStore;
let doubles: PretendDoubles;
let decideFor: RunCaseOptions["decideFor"];
let limits: RunCaseOptions["limits"];
let queue: RunQueue;
let changed: Map<CaseId, number>;

beforeEach(() => {
  store = new CaseStore(openDatabase(":memory:"));
  doubles = new PretendDoubles();
  decideFor = () => simpleVisitor();
  limits = { steps: 25, seconds: 20 };
  changed = new Map();
  setUpQueue(1);
});

function setUpQueue(atOnce: number) {
  const log = createLog("error", () => undefined);
  const note = (id: CaseId) => changed.set(id, (changed.get(id) ?? 0) + 1);
  queue = new RunQueue({
    store,
    atOnce,
    changed: note,
    log,
    run: (id, cancelled) =>
      runCase(id, cancelled, {
        store,
        files,
        doubles,
        decideFor: (run, visit) => decideFor(run, visit),
        emailDomain: "example.com",
        limits,
        changed: note,
        log,
      }),
  });
}
function submit(): CaseId {
  const { id } = store.createCase({ url: "https://parcel.example.net/pay" });
  store.moveCase(id, "checking");
  store.moveCase(id, "queued");
  return id;
}
const ended = (id: CaseId) =>
  expect
    .poll(() => store.getCase(id).status, { timeout: 5000 })
    .toMatch(/^(analysing|failed|cancelled)$/);
const stages = (id: CaseId) => store.runs(id).map((r) => store.stages(r.id).map((s) => s.stage));

test("a visit goes all the way through, and its Double is destroyed", async () => {
  const id = submit();
  queue.start();
  await ended(id);
  expect(store.getCase(id).status).toBe("analysing");
  expect(stages(id)).toEqual([
    ["copying", "waking", "visiting", "saving", "destroying", "destroyed"],
  ]);
  const [run] = store.runs(id);
  expect(run).toMatchObject({ stopReason: "goal_reached", templateVersion: "puppet-1" });
  expect(store.steps(run?.id ?? "run_").length).toBeGreaterThan(5);
  expect(doubles.alive.size).toBe(0);
  // Every step and stage is announced as it happens.
  expect(changed.get(id)).toBeGreaterThan(10);
});

test("every page is kept with its picture, and the video starts on the same clock", async () => {
  const id = submit();
  queue.start();
  await ended(id);
  const run = store.runs(id)[0]?.id ?? "run_";
  const kept = store.evidence(run);
  const pictures = kept.filter(({ kind }) => kind === "screenshot").map(({ at }) => at);
  // Each step has the picture of the page it was decided on.
  expect(pictures).toEqual(expect.arrayContaining(store.steps(run).map(({ at }) => at)));
  // The file that only claimed to be a video was refused.
  expect(kept.filter(({ kind }) => kind === "video")).toMatchObject([{ at: 5, bytes: 4 }]);
  const typed = store.steps(run).map((step) => step.target?.typed);
  expect(typed).toContain(store.getRun(run).persona?.card.number);
});

test("a page that hides gets a second Double, and the visit that saw more is the one that counts", async () => {
  doubles.turnedAway = 1;
  const id = submit();
  queue.start();
  await ended(id);
  expect(store.getCase(id).status).toBe("analysing");
  const [first, second] = store.runs(id);
  expect([first?.stopReason, second?.stopReason]).toEqual(["goal_reached", "goal_reached"]);
  expect(new Set(doubles.made).size).toBe(2);
  expect([doubles.most, doubles.alive.size]).toEqual([1, 0]);
  expect(mainRun(store, store.runs(id))).toEqual(second);
});

test("a page that stays empty is not tried for ever", async () => {
  doubles.turnedAway = 10;
  const id = submit();
  queue.start();
  await ended(id);
  expect(store.getCase(id).status).toBe("analysing");
  expect(doubles.made).toHaveLength(2);
});

test("a check for real people ends the visit, and nobody goes in again", async () => {
  decideFor = () => () =>
    Promise.resolve({
      asks_for: [],
      speaks_to_ai: false,
      note: "It wants to know if I’m a person",
      next: { do: "finish", because: "captcha" },
    });
  const id = submit();
  queue.start();
  await ended(id);
  expect(store.runs(id).map(({ stopReason }) => stopReason)).toEqual(["captcha"]);
});

test("losing the Double in the middle keeps everything up to then", async () => {
  doubles.lostAfter = 3;
  const id = submit();
  queue.start();
  await ended(id);
  const run = store.runs(id)[0];
  expect(run?.stopReason).toBe("double_lost");
  expect(store.getCase(id).status).toBe("analysing");
  expect(store.steps(run?.id ?? "run_").length).toBe(4);
  expect(store.evidence(run?.id ?? "run_").filter((e) => e.kind === "screenshot")).toHaveLength(4);
});

test("the Double is destroyed when it never wakes up", async () => {
  doubles.wakes = false;
  const id = submit();
  queue.start();
  await ended(id);
  expect(store.getCase(id)).toMatchObject({
    status: "failed",
    failureReason: expect.stringContaining("Try again") as string,
  });
  expect(doubles.made).toHaveLength(1);
  expect(doubles.alive.size).toBe(0);
});

test("the Double is destroyed when Claude cannot be reached", async () => {
  decideFor = () => () => Promise.reject(new ModelUnavailableError("The account has no credit"));
  const id = submit();
  queue.start();
  await ended(id);
  // The person is told what it means for them, and not whose bill it was.
  expect(store.getCase(id).failureReason).not.toMatch(/credit|Claude/);
  expect(store.runs(id)[0]?.stopReason).toBe("could_not_decide");
  expect(doubles.alive.size).toBe(0);
});

test("the Double is destroyed when the time is up", async () => {
  limits = { steps: 25, seconds: 0.05 };
  decideFor = () => forever;
  const id = submit();
  queue.start();
  await ended(id);
  expect(store.runs(id)[0]?.stopReason).toBe("time_limit");
  expect(doubles.alive.size).toBe(0);
});

test("the Double is destroyed when the person cancels", async () => {
  decideFor = () => forever;
  const id = submit();
  queue.start();
  await expect.poll(() => stages(id)[0]).toContain("visiting");
  queue.cancel(id);
  await ended(id);
  expect(store.getCase(id).status).toBe("cancelled");
  expect(stages(id)[0]).toContain("destroyed");
  expect(doubles.alive.size).toBe(0);
});

test("no two cases share a Double, and only as many run as there is room for", async () => {
  setUpQueue(2);
  const ids = [submit(), submit(), submit(), submit(), submit()];
  queue.start();
  await Promise.all(ids.map(ended));
  expect(new Set(doubles.made).size).toBe(5);
  expect(new Set(ids.map((id) => store.runs(id)[0]?.doubleName)).size).toBe(5);
  expect(doubles.most).toBe(2);
});

test("people waiting are told how many go first, and can leave the queue", async () => {
  decideFor = () => forever;
  const [first, second, third] = [submit(), submit(), submit()];
  queue.start();
  expect([first, second, third].map((id) => queue.ahead(id))).toEqual([null, 1, 2]);
  queue.cancel(second);
  expect(store.getCase(second).status).toBe("cancelled");
  expect(queue.ahead(third)).toBe(1);
  queue.cancel(first);
  await expect.poll(() => store.getCase(third).status).toBe("running");
  queue.cancel(third);
  await ended(third);
});

/** Claude thinking until it is interrupted. */
const forever: Decide = (_look, signal) =>
  new Promise((_, reject) => {
    signal.addEventListener("abort", () => {
      reject(new Error("interrupted"));
    });
  });
