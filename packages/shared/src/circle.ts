import { z } from "zod";
import { SharedVisit } from "./live.ts";
import { Verdict } from "./model.ts";

const Id = z.string().regex(/^[\w-]{22}$/);
export const PersonName = z.string().trim().min(1).max(40);
export const CircleName = z.string().trim().min(1).max(60);

/** Enough for a family or a street, and too few for a crowd. */
export const MOST_MEMBERS = 12;
export const INVITE_DAYS = 7;

/** A visit on the wall of a circle. */
export const CirclePoster = z.object({
  id: Id,
  /** Who showed it, or null for yourself. */
  from: z.string().nullable(),
  asks: z.boolean(),
  answers: z.number().int().nonnegative(),
  at: z.number().int(),
  address: z.string(),
  outcome: Verdict.shape.outcome.nullable(),
  headline: z.string().nullable(),
  picture: z.string().nullable(),
});
export type CirclePoster = z.infer<typeof CirclePoster>;

export const Circle = z.object({
  id: Id,
  name: CircleName,
  members: z.array(z.object({ id: Id, name: PersonName, you: z.boolean() })),
  /** You look after it: you invite people and can take them out. */
  keeper: z.boolean(),
  /** Until when the last invitation works, if there is one. */
  invitedUntil: z.number().int().nullable(),
  /** The others see it when your Double finds a scam. */
  alerts: z.boolean(),
  visits: z.array(CirclePoster),
});
export type Circle = z.infer<typeof Circle>;

/** What somebody sees before they join. */
export const Invitation = z.object({
  circle: CircleName,
  members: z.array(PersonName),
  joined: z.boolean(),
});
export type Invitation = z.infer<typeof Invitation>;

export const CircleVisit = z.object({
  circle: CircleName,
  from: z.string().nullable(),
  asks: z.boolean(),
  /** Only when whoever showed it wanted that. */
  message: z.string().nullable(),
  answers: z.array(
    z.object({ from: z.string().nullable(), text: z.string(), at: z.number().int() }),
  ),
  visit: SharedVisit,
});
export type CircleVisit = z.infer<typeof CircleVisit>;

export const NewCircle = z.strictObject({ name: CircleName, as: PersonName });
export const Joining = z.strictObject({ as: PersonName });
export const Alerts = z.strictObject({ on: z.boolean() });
export const NewCircleVisit = z.strictObject({
  case: z.string(),
  asks: z.boolean(),
  withMessage: z.boolean(),
});
export const NewAnswer = z.strictObject({ text: z.string().trim().min(1).max(500) });
