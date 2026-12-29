import { z } from "zod";

export const CaseStatus = z.enum([
  "received",
  "checking",
  "awaiting_confirmation",
  "queued",
  "running",
  "analysing",
  "ready",
  "failed",
  "cancelled",
]);
export type CaseStatus = z.infer<typeof CaseStatus>;

/**
 * Every allowed move between stages. `running -> queued` is the one automatic retry after an
 * interrupted run, and `awaiting_confirmation` holds links that could do harm just by being opened.
 */
const NEXT: Record<CaseStatus, readonly CaseStatus[]> = {
  received: ["checking", "failed", "cancelled"],
  checking: ["awaiting_confirmation", "queued", "failed", "cancelled"],
  awaiting_confirmation: ["queued", "failed", "cancelled"],
  queued: ["running", "failed", "cancelled"],
  running: ["analysing", "queued", "failed", "cancelled"],
  analysing: ["ready", "failed", "cancelled"],
  ready: [],
  failed: [],
  cancelled: [],
};

export function canMove(from: CaseStatus, to: CaseStatus): boolean {
  return NEXT[from].includes(to);
}

export function isFinal(status: CaseStatus): boolean {
  return NEXT[status].length === 0;
}
