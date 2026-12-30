import { z } from "zod";
import { CaseStatus } from "./lifecycle.ts";
import { LinkCheck } from "./link.ts";
import { Case, Evidence, Run, Signal, Step, Verdict } from "./model.ts";

/** The short life of a Double, in order. */
export const Stage = z.enum(["copying", "waking", "visiting", "saving", "destroying", "destroyed"]);
export type Stage = z.infer<typeof Stage>;

export const StageEntry = z.object({ stage: Stage, at: z.number().int().nonnegative() });
export type StageEntry = z.infer<typeof StageEntry>;

export const RunView = Run.omit({ caseId: true, doubleName: true }).extend({
  stages: z.array(StageEntry),
  steps: z.array(Step.omit({ runId: true })),
  /** Pictures and videos. A picture belongs to the step with the same time. */
  media: z.array(Evidence.pick({ id: true, kind: true, at: true })),
});
export type RunView = z.infer<typeof RunView>;

/**
 * Everything a page needs to show a case. The live page gets a whole one after every change, so
 * someone who comes back later sees the same thing as someone who never left.
 */
export const CaseView = Case.omit({ message: true }).extend({
  status: CaseStatus,
  link: LinkCheck,
  /** While waiting: how many visits have to end before this one starts. */
  ahead: z.number().int().nonnegative().nullable(),
  runs: z.array(RunView),
  signals: z.array(Signal.omit({ caseId: true })),
  verdict: Verdict.omit({ caseId: true }).nullable(),
  /** Whether the browser that asks is the one that started it. */
  mine: z.boolean(),
});
export type CaseView = z.infer<typeof CaseView>;

/** One of a person's own visits, as it hangs on the wall of past ones. */
export const VisitSummary = Case.pick({ id: true, status: true, createdAt: true }).extend({
  host: z.string(),
  outcome: Verdict.shape.outcome.nullable(),
  headline: z.string().nullable(),
  /** What the Double saw at the moment that mattered most. */
  picture: Evidence.shape.id.nullable(),
});
export type VisitSummary = z.infer<typeof VisitSummary>;

export const MyVisits = z.object({
  keepDays: z.number().int().positive(),
  visits: z.array(VisitSummary),
});
export type MyVisits = z.infer<typeof MyVisits>;

export const NewCase = z.strictObject({
  /** A link, or the whole message it came in. The message says who the sender pretends to be. */
  text: z.string().min(1).max(10_000),
  /** Which link to open, when the message has more than one. */
  link: z.string().min(1).max(4096).optional(),
});
export type NewCase = z.infer<typeof NewCase>;
