import type { Outcome, RequestedItem } from "./model.ts";

/** What each thing a page can ask for is called when talking to a person. */
export const ITEM_NAMES: Record<RequestedItem, string> = {
  full_name: "your name",
  email: "your email",
  phone: "your phone number",
  address: "your address",
  date_of_birth: "your date of birth",
  username: "your username",
  password: "your password",
  card_number: "your card number",
  card_expiry: "your card’s expiry date",
  card_security_code: "your card’s security code",
  bank_account: "your bank account number",
  one_time_code: "the code from your bank or phone",
  national_id: "your national ID number",
  id_photo: "a photo of your ID",
  crypto_phrase: "your wallet’s recovery words",
  remote_access: "control of your device",
  money_transfer: "a money transfer",
  other: "something else",
};

export const OUTCOME_NAMES: Record<Outcome, string> = {
  scam: "This is a scam",
  very_suspicious: "Very suspicious",
  could_not_tell: "We couldn’t tell",
  nothing_bad_this_time: "Nothing bad happened this time",
};

/** `a, b and c` */
export function inWords(items: readonly string[]): string {
  if (items.length < 2) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1) ?? ""}`;
}
