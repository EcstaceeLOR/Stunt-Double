import { HOME, TEMPLATE } from "@stunt-double/shared/sprites";
import { beforeEach, expect, test } from "vitest";
import type { Doubles } from "../doubles/doubles.ts";
import { createLog } from "../log.ts";
import { CaseStore } from "../store/case-store.ts";
import { openDatabase } from "../store/database.ts";
import { recoverInterrupted, sweepStrays } from "./strays.ts";

let store: CaseStore;
let alive: string[];
let said: string[];
let active: string[];
beforeEach(() => {
  store = new CaseStore(openDatabase(":memory:"));
  alive = [];
  said = [];
  active = [];
});

const log = createLog("info", (line) => said.push(line));
const doubles: Doubles = {
  list: () => Promise.resolve([...alive]),
  destroy: (name) => {
    alive = alive.filter((one) => one !== name);
    return Promise.resolve();
  },
  template: () => Promise.resolve("puppet-1"),
  copy: () => Promise.resolve(),
  wake: () => Promise.reject(new Error("not used here")),
};
const sweep = () => sweepStrays({ store, doubles, log, isActive: (id) => active.includes(id) });

function visiting(name: string) {
  const { id } = store.createCase({ url: "https://parcel.example.net/" });
  store.moveCase(id, "checking");
  store.moveCase(id, "queued");
  return { id, again: () => startVisit(id, name) };
}
function startVisit(id: ReturnType<typeof visiting>["id"], name: string) {
  store.moveCase(id, "running");
  alive.push(name);
  return store.startRun(id, { name, templateVersion: "puppet-1", persona: null });
}

test("when Home stops in the middle of a visit, nothing is left behind and the visit is made again", async () => {
  const { id, again } = visiting("double-run-1");
  const run = again();
  // Home starts again here.
  recoverInterrupted(store, log);
  await sweep();
  expect(alive).toEqual([]);
  expect(store.getRun(run.id).stopReason).toBe("interrupted");
  expect(store.getCase(id).status).toBe("queued");
});

test("a visit that is cut off twice is given up", async () => {
  const { id, again } = visiting("double-run-1");
  again();
  recoverInterrupted(store, log);
  startVisit(id, "double-run-2");
  recoverInterrupted(store, log);
  await sweep();
  expect(store.getCase(id)).toMatchObject({
    status: "failed",
    failureReason: expect.stringContaining("twice") as string,
  });
  expect(alive).toEqual([]);
});

test("a Double that is still working is left alone, and goes once its visit is over", async () => {
  const { id, again } = visiting("double-run-1");
  const run = again();
  active = [id];
  await sweep();
  expect(alive).toEqual(["double-run-1"]);
  store.finishRun(run.id, "goal_reached");
  await sweep();
  expect(alive).toEqual([]);
});

test("Home, the template and anything we did not make are never destroyed", async () => {
  // Even if the database were wrong about them.
  const { id } = visiting("unused");
  const run = startVisit(id, TEMPLATE.name);
  store.finishRun(run.id, "goal_reached");
  alive = [HOME.name, TEMPLATE.name, "double-run-somebody-elses"];
  await sweep();
  expect(alive).toHaveLength(3);
  expect(said.filter((line) => line.includes("left alone"))).toHaveLength(3);
});
