import { z } from "zod";
import { CaseStatus } from "./lifecycle.ts";
import { Persona } from "./persona.ts";
import { Box } from "./puppet.ts";

const id = <P extends string>(prefix: P) =>
  z.templateLiteral([prefix, "_", z.string().regex(/^[A-Za-z0-9_-]{22}$/)]);

export const CaseId = id("case");
export type CaseId = z.infer<typeof CaseId>;
export const RunId = id("run");
export type RunId = z.infer<typeof RunId>;
export const StepId = id("step");
export type StepId = z.infer<typeof StepId>;
export const EvidenceId = id("ev");
export type EvidenceId = z.infer<typeof EvidenceId>;
export const SignalId = id("sig");
export type SignalId = z.infer<typeof SignalId>;

const timestamp = z.number().int().nonnegative();
/** Milliseconds since the run started. Video, steps and events all share this clock. */
const runClock = z.number().int().nonnegative();
export const Sha256 = z.string().regex(/^[0-9a-f]{64}$/);

/** Things a page can ask a visitor to hand over. */
export const RequestedItem = z.enum([
  "full_name",
  "email",
  "phone",
  "address",
  "date_of_birth",
  "username",
  "password",
  "card_number",
  "card_expiry",
  "card_security_code",
  "bank_account",
  "one_time_code",
  "national_id",
  "id_photo",
  "crypto_phrase",
  "remote_access",
  "money_transfer",
  "other",
]);
export type RequestedItem = z.infer<typeof RequestedItem>;

export const Case = z.object({
  id: CaseId,
  status: CaseStatus,
  /** Exactly what was submitted. Never rendered as a link. */
  url: z.string().min(1).max(4096),
  /** The message the link arrived in, when there was one. */
  message: z.string().max(10_000).nullable(),
  failureReason: z.string().max(200).nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
});
export type Case = z.infer<typeof Case>;

export const StopReason = z.enum([
  "goal_reached",
  "page_looped",
  "step_limit",
  "time_limit",
  "budget_limit",
  "captcha",
  "needs_real_person",
  "needs_real_payment",
  "official_site",
  "site_unreachable",
  "cancelled",
  "interrupted",
  "double_lost",
  "could_not_decide",
  "internal_error",
]);
export type StopReason = z.infer<typeof StopReason>;

/** One visit to one link by one Double. */
export const Run = z.object({
  id: RunId,
  caseId: CaseId,
  attempt: z.number().int().min(1),
  doubleName: z.string().min(1).max(63).nullable(),
  templateVersion: z.string().min(1).max(100).nullable(),
  /** Who the Double pretended to be, kept so the replay shows exactly what was typed. */
  persona: Persona.nullable(),
  stopReason: StopReason.nullable(),
  startedAt: timestamp,
  finishedAt: timestamp.nullable(),
});
export type Run = z.infer<typeof Run>;

export const Step = z.object({
  id: StepId,
  runId: RunId,
  index: z.number().int().nonnegative(),
  at: runClock,
  /** What the Double did, in words a person would use. */
  note: z.string().min(1).max(500),
  action: z.string().min(1).max(40),
  pageUrl: z.string().max(4096),
  pageTitle: z.string().max(500),
  requested: z.array(RequestedItem),
  handedOver: z.array(RequestedItem),
  /** What it was done to, so the replay can point at it. */
  target: z
    .object({
      label: z.string().max(200),
      box: Box.nullable(),
      /** The made-up answer that was typed or chosen. */
      typed: z.string().max(200).nullable(),
    })
    .nullable(),
  /** The screen had something on it meant for an AI rather than a person. */
  speaksToAi: z.boolean(),
  /** Set when a rule of engagement refused the action. */
  blockedBy: z.string().max(60).nullable(),
});
export type Step = z.infer<typeof Step>;

export const EvidenceKind = z.enum(["screenshot", "video", "page_text", "events", "voice"]);
export type EvidenceKind = z.infer<typeof EvidenceKind>;

export const Evidence = z.object({
  id: EvidenceId,
  runId: RunId,
  stepId: StepId.nullable(),
  kind: EvidenceKind,
  sha256: Sha256,
  mediaType: z.string().min(1).max(100),
  bytes: z.number().int().nonnegative(),
  at: runClock,
  /** For a voice clip: the words that are spoken in it. */
  said: z.string().max(2000).nullable(),
});
export type Evidence = z.infer<typeof Evidence>;

/** A fact found without the model. `unknown` means the check could not be made, not that it passed. */
export const Signal = z.object({
  id: SignalId,
  caseId: CaseId,
  stepId: StepId.nullable(),
  kind: z.string().regex(/^[a-z][a-z0-9_]{1,59}$/),
  state: z.enum(["warning", "clear", "unknown"]),
  summary: z.string().min(1).max(300),
  source: z.string().min(1).max(100),
});
export type Signal = z.infer<typeof Signal>;

export const Outcome = z.enum([
  "scam",
  "very_suspicious",
  "could_not_tell",
  "nothing_bad_this_time",
]);
export type Outcome = z.infer<typeof Outcome>;

/** A statement shown to the user. It must point at the steps or signals that prove it. */
export const Claim = z.object({
  text: z.string().min(1).max(400),
  evidence: z.array(z.union([StepId, SignalId])).min(1),
});
export type Claim = z.infer<typeof Claim>;

export const Verdict = z.object({
  caseId: CaseId,
  outcome: Outcome,
  headline: z.string().min(1).max(160),
  claims: z.array(Claim),
  /** The step where a real person would have lost money or access. */
  turningPoint: StepId.nullable(),
  createdAt: timestamp,
});
export type Verdict = z.infer<typeof Verdict>;
