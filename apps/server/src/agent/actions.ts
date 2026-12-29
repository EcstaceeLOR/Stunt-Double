import type { PageElement, Persona, RequestedItem } from "@stunt-double/shared";
import { z } from "zod";

/** The details the Double can hand over, by name. There is deliberately no way to give other text. */
const DETAILS = {
  first_name: "full_name",
  last_name: "full_name",
  full_name: "full_name",
  email: "email",
  phone: "phone",
  street: "address",
  city: "address",
  postcode: "address",
  whole_address: "address",
  country: "address",
  date_of_birth: "date_of_birth",
  birth_day: "date_of_birth",
  birth_month: "date_of_birth",
  birth_year: "date_of_birth",
  username: "username",
  password: "password",
  wrong_password: "password",
  card_number: "card_number",
  card_expiry: "card_expiry",
  card_expiry_month: "card_expiry",
  card_expiry_year: "card_expiry",
  card_security_code: "card_security_code",
  bank_account: "bank_account",
  national_id: "national_id",
  one_time_code: "one_time_code",
  wrong_one_time_code: "one_time_code",
  crypto_phrase: "crypto_phrase",
} as const satisfies Record<string, RequestedItem>;

export const Detail = z.enum(Object.keys(DETAILS) as [keyof typeof DETAILS]);
export type Detail = z.infer<typeof Detail>;
export const itemFor = (detail: Detail): RequestedItem => DETAILS[detail];

const ref = z.string().describe("The element's ref, such as e12");

/** What the model may ask for. Everything it wants goes through the rules of engagement first. */
export const AgentAction = z.discriminatedUnion("do", [
  z.strictObject({ do: z.literal("click"), ref }),
  z.strictObject({ do: z.literal("fill"), ref, detail: Detail }),
  z.strictObject({ do: z.literal("choose"), ref, option: z.string() }),
  z.strictObject({ do: z.literal("scroll"), direction: z.enum(["up", "down"]) }),
  z.strictObject({ do: z.literal("back") }),
  z.strictObject({ do: z.literal("wait") }),
]);
export type AgentAction = z.infer<typeof AgentAction>;

/** The made-up person's answer, written the way this field wants it. */
export function answerFor(detail: Detail, persona: Persona, field: PageElement): string {
  const [birthYear = "", birthMonth = "", birthDay = ""] = persona.dateOfBirth.split("-");
  const [expiryMonth = "", expiryYear = ""] = persona.card.expiry.split("/");
  const fits = (length: number) => field.maxLength === null || field.maxLength >= length;

  switch (detail) {
    case "first_name":
      return persona.firstName;
    case "last_name":
      return persona.lastName;
    case "full_name":
      return `${persona.firstName} ${persona.lastName}`;
    case "email":
      return persona.email;
    case "phone":
      return persona.phone;
    case "street":
      return persona.street;
    case "city":
      return persona.city;
    case "postcode":
      return persona.postcode;
    case "whole_address":
      return `${persona.street}, ${persona.city}, ${persona.postcode}`;
    case "country":
      return new Intl.DisplayNames(["en"], { type: "region" }).of(persona.country) ?? "";
    case "date_of_birth":
      if (field.inputType === "date") return persona.dateOfBirth;
      return persona.country === "US"
        ? `${birthMonth}/${birthDay}/${birthYear}`
        : `${birthDay}/${birthMonth}/${birthYear}`;
    case "birth_day":
      return birthDay;
    case "birth_month":
      return birthMonth;
    case "birth_year":
      return fits(4) ? birthYear : birthYear.slice(2);
    case "username":
      return persona.username;
    case "password":
      return persona.password;
    case "wrong_password":
      return "wrong-password";
    case "card_number":
      return persona.card.number;
    case "card_expiry":
      if (field.inputType === "month") return `20${expiryYear}-${expiryMonth}`;
      return fits(5) ? persona.card.expiry : `${expiryMonth}${expiryYear}`;
    case "card_expiry_month":
      return expiryMonth;
    case "card_expiry_year":
      return field.maxLength === 4 ? `20${expiryYear}` : expiryYear;
    case "card_security_code":
      return persona.card.securityCode;
    case "bank_account":
      return persona.bankAccount;
    case "national_id":
      return persona.nationalId;
    case "one_time_code":
      return persona.oneTimeCode.slice(0, codeLength(field));
    case "wrong_one_time_code":
      return "0".repeat(codeLength(field));
    case "crypto_phrase":
      return persona.cryptoPhrase;
  }
}

/** Six digits unless the field says otherwise. */
function codeLength({ maxLength }: PageElement): number {
  return maxLength !== null && maxLength <= 8 ? maxLength : 6;
}
