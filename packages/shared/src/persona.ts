import { z } from "zod";

export const Country = z.enum([
  "GB",
  "US",
  "CA",
  "AU",
  "IE",
  "FR",
  "DE",
  "ES",
  "IT",
  "NL",
  "NG",
  "IN",
]);
export type Country = z.infer<typeof Country>;

/** The made-up person a Double pretends to be. Nothing here belongs to anyone. */
export const Persona = z.object({
  country: Country,
  locale: z.string(),
  timezone: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  email: z.email(),
  phone: z.string(),
  street: z.string(),
  city: z.string(),
  postcode: z.string(),
  /** ISO date. */
  dateOfBirth: z.iso.date(),
  username: z.string(),
  password: z.string(),
  card: z.object({
    number: z.string(),
    /** MM/YY */
    expiry: z.string(),
    securityCode: z.string(),
  }),
  bankAccount: z.string(),
  nationalId: z.string(),
  /** Digits to answer a code request with, cut to the length asked for. */
  oneTimeCode: z.string().regex(/^\d{8}$/),
  cryptoPhrase: z.string(),
});
export type Persona = z.infer<typeof Persona>;
