import { z } from "zod";
import { CaseStatus } from "./lifecycle.ts";
import { LinkCheck } from "./link.ts";
import { Case, Evidence, Run, Signal, Step, Verdict } from "./model.ts";
import { SHARE_DAYS } from "./outside.ts";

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

/** One line of the film, read out loud. It belongs to one step. */
export const Clip = z.object({
  id: Evidence.shape.id,
  stepId: Evidence.shape.stepId,
  said: z.string(),
});
export type Clip = z.infer<typeof Clip>;

export const Share = z.object({
  id: z.string().regex(/^[\w-]{22}$/),
  expiresAt: z.number().int().positive(),
});
export type Share = z.infer<typeof Share>;

/** What a visit looks like to someone else. The address is blurred, and nothing leads there. */
export const SharedVisit = Case.pick({ createdAt: true }).extend({
  address: z.string(),
  practice: z.boolean(),
  runs: z.array(RunView.extend({ steps: z.array(Step.omit({ runId: true, pageUrl: true })) })),
  signals: z.array(Signal.omit({ caseId: true })),
  verdict: Verdict.omit({ caseId: true }).nullable(),
});
export type SharedVisit = z.infer<typeof SharedVisit>;

export const NewShare = z.strictObject({ days: z.literal(SHARE_DAYS) });

/** An email that a scammer sent to the made-up person. Only words, never anything to tap. */
export const FollowUp = z.object({
  at: z.number().int(),
  from: z.string(),
  subject: z.string(),
  text: z.string(),
  links: z.array(z.string()),
  files: z.array(z.string()),
});
export type FollowUp = z.infer<typeof FollowUp>;

export const Watching = z.object({
  until: z.number().int(),
  over: z.boolean(),
  /** The page took the address. Otherwise nobody can write to it. */
  given: z.boolean(),
  emails: z.array(FollowUp),
});
export type Watching = z.infer<typeof Watching>;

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
  /** The link that shows it to others, while there is one. */
  share: Share.nullable(),
  /** What the scammer sent afterwards, if somebody wanted to know. */
  watching: Watching.nullable(),
});
export type CaseView = z.infer<typeof CaseView>;

/** A report that gets a scam page taken down. The person sends it, never Stunt Double. */
export const Takedown = z.object({
  /** It was one of our own traps, so there is nobody to send it to. */
  practice: z.boolean(),
  /** The page that did the harm, to put into a form and never to open. */
  page: z.string(),
  subject: z.string(),
  text: z.string(),
  /** Who can switch it off, as far as the public registers say. */
  contacts: z.array(
    z.object({ role: z.enum(["host", "registrar"]), name: z.string().max(100), email: z.email() }),
  ),
  /** The company it pretends to be, with a site that is really theirs. */
  brand: z.object({ name: z.string(), site: z.string() }).nullable(),
});
export type Takedown = z.infer<typeof Takedown>;

/** An evidence file, for a bank or the police. */
export const Proof = z.object({
  /** Whether one can be made: Box is connected, and it was a scam for certain. */
  can: z.boolean(),
  /** What stands in the link to the one there is. */
  id: z
    .string()
    .regex(/^[\w-]{22}$/)
    .nullable(),
});
export type Proof = z.infer<typeof Proof>;

/** One of a person's own visits, as it hangs on the wall of past ones. */
export const PastVisit = Case.pick({ id: true, status: true, createdAt: true }).extend({
  /** How many emails came afterwards. */
  emails: z.number().int().nonnegative(),
  host: z.string(),
  outcome: Verdict.shape.outcome.nullable(),
  headline: z.string().nullable(),
  /** What the Double saw at the moment that mattered most. */
  picture: Evidence.shape.id.nullable(),
});
export type PastVisit = z.infer<typeof PastVisit>;

export const MyVisits = z.object({
  keepDays: z.number().int().positive(),
  visits: z.array(PastVisit),
});
export type MyVisits = z.infer<typeof MyVisits>;

export const NewCase = z.strictObject({
  /** A link, or the whole message it came in. The message says who the sender pretends to be. */
  text: z.string().min(1).max(10_000),
  /** Which link to open, when the message has more than one. */
  link: z.string().min(1).max(4096).optional(),
});
export type NewCase = z.infer<typeof NewCase>;
