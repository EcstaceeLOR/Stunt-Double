import { z } from "zod";

/** Why a link needs a person's attention before anyone opens it. */
export const LinkConcern = z.enum([
  "password_reset",
  "sign_in",
  "confirmation",
  "invitation",
  "unsubscribe",
  "approval",
  "secret_token",
]);
export type LinkConcern = z.infer<typeof LinkConcern>;

export const LinkRefusal = z.enum([
  "not_a_link",
  "not_a_web_link",
  "private_address",
  "unusual_port",
  "unknown_domain",
  "too_long",
]);
export type LinkRefusal = z.infer<typeof LinkRefusal>;

export const LinkCheck = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("refuse"), reason: LinkRefusal, message: z.string() }),
  z.object({
    /** `ask` means opening it could itself do something, so a person has to agree first. */
    decision: z.enum(["go", "ask"]),
    url: z.string(),
    host: z.string(),
    /** The part of the address someone had to register, such as `example.co.uk`. */
    site: z.string(),
    concerns: z.array(z.object({ kind: LinkConcern, message: z.string() })),
    /** Set when the site belongs to a well-known organisation. */
    official: z.string().nullable(),
    /** Set when the address imitates a well-known organisation it does not belong to. */
    imitates: z.string().nullable(),
    /** A real site where anyone can post, so the page itself could be by anyone. */
    anyoneCanPost: z.boolean(),
    shortened: z.boolean(),
    /** Another address tucked inside this one, which it may send visitors on to. */
    leadsTo: z.string().nullable(),
    /** What the link says about the person who received it. */
    personalDetails: z.array(z.enum(["email", "phone", "name"])),
    /** The same link with those details swapped for made-up ones. */
    withoutPersonalDetails: z.string().nullable(),
  }),
]);
export type LinkCheck = z.infer<typeof LinkCheck>;
