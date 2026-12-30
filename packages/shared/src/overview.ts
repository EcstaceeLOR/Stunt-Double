import { z } from "zod";
import { CaseId, Outcome, RunId, StopReason } from "./model.ts";

/** One visit as whoever runs the server sees it: how it went, and nothing about what it was. */
export const RunReport = z.object({
  case: CaseId,
  run: RunId,
  attempt: z.number().int(),
  practice: z.boolean(),
  startedAt: z.number().int(),
  ended: StopReason.nullable(),
  /** It ended because of us, and not because of the page. */
  failed: z.boolean(),
  outcome: Outcome.nullable(),
  steps: z.number().int(),
  /** Milliseconds until the Double was ready, on the page, and until its computer was gone. */
  ready: z.number().int().nullable(),
  visit: z.number().int().nullable(),
  cleanUp: z.number().int().nullable(),
  modelCalls: z.number().int(),
  costUsd: z.number(),
});
export type RunReport = z.infer<typeof RunReport>;

export const Alert = z.object({
  kind: z.enum(["failing", "left_over", "spending", "no_model", "backup", "passes"]),
  text: z.string(),
  since: z.number().int(),
});
export type Alert = z.infer<typeof Alert>;

/** Everything on the owner’s page. */
export const Overview = z.object({
  release: z.string(),
  startedAt: z.number().int(),
  paused: z.boolean(),
  alerts: z.array(Alert),
  waiting: z.number().int(),
  active: z.number().int(),
  atOnce: z.number().int(),
  /** The last 24 hours. */
  day: z.object({
    visits: z.number().int(),
    practice: z.number().int(),
    failed: z.number().int(),
    spentUsd: z.number(),
    capUsd: z.number(),
  }),
  /** The newest first. */
  runs: z.array(RunReport),
});
export type Overview = z.infer<typeof Overview>;
