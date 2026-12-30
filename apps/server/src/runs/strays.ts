import type { CaseId } from "@stunt-double/shared";
import { DOUBLE_NAME_PREFIX } from "@stunt-double/shared/sprites";
import type { Doubles } from "../doubles/doubles.ts";
import type { Log } from "../log.ts";
import type { CaseStore } from "../store/case-store.ts";

/** The first interruption is bad luck. After a second one, the page itself may be the cause. */
const VISITS = 2;

/**
 * Runs once, before anything else, when Home starts. A visit that was only being prepared never
 * began, and whoever started it was told so. Any visit still marked as going on was cut off,
 * so its case goes back to the front of the queue, once. Its Double is left for the sweep.
 */
export function recoverInterrupted(store: CaseStore, log: Log): void {
  for (const { id } of store.casesByStatus("checking"))
    store.moveCase(id, "failed", "It was cut off before the Double could leave. Try again.");
  for (const run of store.unfinishedRuns()) {
    store.finishRun(run.id, "interrupted");
    if (store.getCase(run.caseId).status !== "running") continue;
    // Cut off on its second look, so the first one still counts.
    if (store.runs(run.caseId).some(({ stopReason }) => stopReason !== "interrupted"))
      store.moveCase(run.caseId, "analysing");
    else if (run.attempt < VISITS) store.moveCase(run.caseId, "queued");
    else
      store.moveCase(
        run.caseId,
        "failed",
        "The visit was cut off twice, so it was given up. Try again later.",
      );
    log.warn(`${run.id} was cut off when Home stopped`);
  }
}

export interface SweepOptions {
  store: CaseStore;
  doubles: Doubles;
  /** Whether a visit for this case is going on right now. */
  isActive: (id: CaseId) => boolean;
  log: Log;
}

/**
 * Destroys Doubles whose visit is over. A Double is only ever destroyed if it has a Double's name
 * and this database remembers making it. Anything else is reported and left alone. Gives back the
 * names of those that are still there.
 */
export async function sweepStrays({
  store,
  doubles,
  isActive,
  log,
}: SweepOptions): Promise<string[]> {
  const left: string[] = [];
  for (const name of await doubles.list()) {
    const run = name.startsWith(DOUBLE_NAME_PREFIX) ? store.runOn(name) : null;
    if (!run) {
      log.warn(`${name} looks like a Double, but no visit here made it. It was left alone.`);
      left.push(name);
      continue;
    }
    if (isActive(run.caseId) && run.finishedAt === null) continue;
    try {
      await doubles.destroy(name);
      log.info(`Destroyed ${name}, which was left over from ${run.id}`);
    } catch (error) {
      log.error(`${name} is left over and could not be destroyed: ${String(error)}`);
      left.push(name);
    }
  }
  return left;
}
