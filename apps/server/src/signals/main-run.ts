import type { Run } from "@stunt-double/shared";
import type { CaseStore } from "../store/case-store.ts";

/**
 * The visit a verdict is about, when there was more than one: the one that got furthest. A visit
 * that was cut off by a restart only counts if there is no other.
 */
export function mainRun(store: CaseStore, runs: Run[]): Run | undefined {
  const whole = runs.filter(({ stopReason }) => stopReason !== "interrupted");
  let best: Run | undefined;
  let most = -1;
  for (const run of whole.length > 0 ? whole : runs) {
    const steps = store.steps(run.id).length;
    if (steps >= most) [best, most] = [run, steps];
  }
  return best;
}
