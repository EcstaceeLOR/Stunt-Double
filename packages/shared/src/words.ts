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

/** The same things as labels. */
export const SHORT_NAMES: Record<RequestedItem, string> = {
  full_name: "Name",
  email: "Email",
  phone: "Phone number",
  address: "Address",
  date_of_birth: "Date of birth",
  username: "Username",
  password: "Password",
  card_number: "Card number",
  card_expiry: "Card expiry",
  card_security_code: "Security code",
  bank_account: "Bank account",
  one_time_code: "One-time code",
  national_id: "National ID",
  id_photo: "Photo of ID",
  crypto_phrase: "Recovery words",
  remote_access: "Control of the device",
  money_transfer: "Money",
  other: "Something else",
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

const WORST_FIRST: RequestedItem[] = [
  "crypto_phrase",
  "remote_access",
  "one_time_code",
  "card_number",
  "card_security_code",
  "card_expiry",
  "password",
  "bank_account",
  "money_transfer",
  "national_id",
  "id_photo",
];

/** The things that were asked for or given, worst first, with a card’s three parts as one thing. */
export function thingsIn(items: Iterable<RequestedItem>): string[] {
  const all = [...new Set(items)];
  const cardParts = all.filter((item) => item.startsWith("card_"));
  const rank = (item: RequestedItem) => (WORST_FIRST.indexOf(item) + 100) % 100;
  const names = all
    .sort((a, b) => rank(a) - rank(b))
    .map((item) =>
      cardParts.length > 1 && item.startsWith("card_") ? "your card details" : ITEM_NAMES[item],
    );
  return [...new Set(names)];
}
