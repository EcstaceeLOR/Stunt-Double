import type { Country } from "@stunt-double/shared";

/**
 * Details set aside so that they never belong to anyone. Everything a Double could type that might
 * otherwise reach a real person, card or account comes from here.
 */

const range = (prefix: string, digits: number, from: number, count: number) => ({
  has: (value: string) => {
    const rest = value.replace(/\D/g, "");
    const n = Number(rest.slice(prefix.length));
    const fits = rest.startsWith(prefix) && rest.length === prefix.length + digits;
    return fits && n >= from && n < from + count;
  },
  pick: (random: (max: number) => number) =>
    prefix + String(from + random(count)).padStart(digits, "0"),
});

/** Number ranges regulators keep for film and television. */
const DRAMA_NUMBERS = {
  // Ofcom, "Numbers for drama": 07700 900000 to 900999
  GB: range("07700900", 3, 0, 1000),
  // North American Numbering Plan: 555-0100 to 555-0199, in any area code
  US: range("212555", 4, 100, 100),
  CA: range("613555", 4, 100, 100),
  // ARCEP: 06 39 98 xx xx
  FR: range("063998", 4, 0, 10_000),
  // Telekom, listed by the Bundesnetzagentur: 0171 39200 00 to 99
  DE: range("017139200", 2, 0, 100),
};

// ACMA publishes single numbers rather than a range.
const AUSTRALIAN_DRAMA_NUMBERS = [
  "0491570006",
  "0491570156",
  "0491570157",
  "0491570158",
  "0491570159",
  "0491570110",
];

/** Countries with no confirmed drama range borrow one, because a likely-looking number may be real. */
const BORROWED: Partial<Record<Country, keyof typeof DRAMA_NUMBERS>> = {
  IE: "GB",
  NG: "GB",
  IN: "GB",
  ES: "FR",
  IT: "FR",
  NL: "DE",
};
const CALLING_CODE = { GB: "44", US: "1", CA: "1", FR: "33", DE: "49" };

export function reservedPhone(country: Country, random: (max: number) => number): string {
  if (country === "AU") return AUSTRALIAN_DRAMA_NUMBERS[random(6)] ?? "0491570006";
  const lender = BORROWED[country];
  if (!lender) return DRAMA_NUMBERS[country as keyof typeof DRAMA_NUMBERS].pick(random);
  const national = DRAMA_NUMBERS[lender].pick(random);
  return `+${CALLING_CODE[lender]}${national.replace(/^0/, "")}`;
}

export function isReservedPhone(phone: string): boolean {
  if (AUSTRALIAN_DRAMA_NUMBERS.includes(phone)) return true;
  const national = phone.replace(/^\+(44|33|49)/, "0").replace(/^\+1/, "");
  return Object.values(DRAMA_NUMBERS).some((numbers) => numbers.has(national));
}

/** Card numbers payment companies publish for testing. No bank has issued them. */
export const TEST_CARDS = [
  { number: "4111111111111111", codeLength: 3 },
  { number: "4242424242424242", codeLength: 3 },
  { number: "5555555555554444", codeLength: 3 },
  { number: "5105105105105100", codeLength: 3 },
];

/** Example account numbers from public documentation, in the form each country expects. */
export const EXAMPLE_ACCOUNTS: Record<Country, string> = {
  GB: "GB82WEST12345698765432",
  IE: "GB82WEST12345698765432",
  FR: "FR1420041010050500013M02606",
  DE: "DE89370400440532013000",
  ES: "ES9121000418450200051332",
  IT: "IT60X0542811101000000123456",
  NL: "NL91ABNA0417164300",
  US: "000123456789",
  CA: "000123456789",
  AU: "000123456",
  NG: "0000000000",
  IN: "000000000000",
};

/** Identity numbers that can never be issued. */
export const IMPOSSIBLE_IDS: Partial<Record<Country, string>> = {
  // The example printed on government forms. No real number starts with QQ.
  GB: "QQ123456C",
  // No Social Security number has ever had the middle digits 00.
  US: "123-00-6789",
};

/** From the published BIP-39 test vectors. Anyone can open the wallet, so nobody keeps money in it. */
export const TEST_CRYPTO_PHRASE =
  "legal winner thank year wave sausage worth useful legal winner thank yellow";
