import { RANGE_SITES } from "@stunt-double/range";
import type { CaseId } from "@stunt-double/shared";
import { beforeEach, expect, test } from "vitest";
import { PaperDouble, simpleVisitor } from "../agent/training.ts";
import { type Decide, DoubleLostError } from "../agent/visit.ts";
import type { Doubles } from "../doubles/doubles.ts";
import { createLog } from "../log.ts";
import { ModelUnavailableError } from "../model/model-client.ts";
import { CaseStore } from "../store/case-store.ts";
import { openDatabase } from "../store/database.ts";
import { runCase, type RunCaseOptions } from "./run-case.ts";
import { RunQueue } from "./run-queue.ts";

const parcel = RANGE_SITES.find((site) => site.id === "parcel-fee");
if (!parcel) throw new Error("The parcel practice site is missing");

/** Keeps count of its Doubles, the way Fly would. */
class PretendDoubles implements Doubles {
  readonly alive = new Set<string>();
  readonly made: string[] = [];
  most = 0;
  wakes = true;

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
    return Promise.resolve(new PaperDouble(parcel as NonNullable<typeof parcel>));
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
        doubles,
        decideFor: (run) => decideFor(run),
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
  expect(stages(id)).toEqual([["copying", "waking", "visiting", "destroying", "destroyed"]]);
  const [run] = store.runs(id);
  expect(run).toMatchObject({ stopReason: "goal_reached", templateVersion: "puppet-1" });
  expect(store.steps(run?.id ?? "run_").length).toBeGreaterThan(5);
  expect(doubles.alive.size).toBe(0);
  // Every step and stage is announced as it happens.
  expect(changed.get(id)).toBeGreaterThan(10);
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
