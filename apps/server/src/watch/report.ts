import type { Run, RunReport, Stage, StopReason } from "@stunt-double/shared";
import { practiceSite } from "@stunt-double/shared/practice";
import type { CaseStore } from "../store/case-store.ts";
import type { ModelCallStore } from "../store/model-calls.ts";

/** Endings that say something about us. All the others say something about the page. */
const OUR_FAULT = new Set<StopReason>([
  "double_lost",
  "could_not_decide",
  "internal_error",
  "interrupted",
]);

/** How one visit went, without a word about who sent it or where it led. */
export function reportOn(
  run: Run,
  { store, modelCalls }: { store: CaseStore; modelCalls: ModelCallStore },
): RunReport {
  const stages = store.stages(run.id);
  const at = (stage: Stage) => stages.find((entry) => entry.stage === stage)?.at ?? null;
  const between = (from: number | null, to: number | null) =>
    from === null || to === null ? null : Math.max(0, to - from);
  const leaving = at("destroying");
  const { calls, costUsd } = modelCalls.forRun(run.id);
  return {
    case: run.caseId,
    run: run.id,
    attempt: run.attempt,
    practice: practiceSite(store.getCase(run.caseId).url) !== null,
    startedAt: run.startedAt,
    ended: run.stopReason,
    failed: run.stopReason !== null && OUR_FAULT.has(run.stopReason),
    outcome: store.verdict(run.caseId)?.outcome ?? null,
    steps: store.steps(run.id).length,
    ready: between(at("copying"), at("visiting")),
    visit: between(at("visiting"), leaving),
    cleanUp: between(leaving, at("destroyed")),
    modelCalls: calls,
    costUsd,
  };
}
