import { randomInt } from "node:crypto";
import { type Country, Persona } from "@stunt-double/shared";
import {
  EXAMPLE_ACCOUNTS,
  IMPOSSIBLE_IDS,
  reservedPhone,
  TEST_CARDS,
  TEST_CRYPTO_PHRASE,
} from "./reserved.ts";

interface Place {
  locale: string;
  timezone: string;
  first: string;
  last: string;
  /** A street name that does not exist in that town. */
  street: string;
  city: string;
  /** A postcode for a large organisation or a whole district, never a few homes. */
  postcode: string;
}

const PLACES: Record<Country, Place> = {
  GB: {
    locale: "en-GB",
    timezone: "Europe/London",
    first: "June Doris Alan Margaret Derek Sheila",
    last: "Marlow Tibbs Fernley Pockett Wainby",
    street: "Sample Teapot Row",
    city: "London",
    postcode: "W1A 1AA",
  },
  US: {
    locale: "en-US",
    timezone: "America/New_York",
    first: "June Walter Betty Harold Nancy Gene",
    last: "Marlow Tibbits Fernley Pickwell Wainby",
    street: "Sample Teapot Ave",
    city: "Schenectady",
    postcode: "12345",
  },
  CA: {
    locale: "en-CA",
    timezone: "America/Toronto",
    first: "June Walter Betty Gordon Nancy",
    last: "Marlow Tibbits Fernley Pickwell",
    street: "Sample Teapot Cres",
    city: "Ottawa",
    postcode: "K1A 0B1",
  },
  AU: {
    locale: "en-AU",
    timezone: "Australia/Sydney",
    first: "June Bruce Beryl Kevin Noreen",
    last: "Marlow Tibbs Fernley Pockett",
    street: "Sample Teapot St",
    city: "Canberra",
    postcode: "2600",
  },
  IE: {
    locale: "en-IE",
    timezone: "Europe/Dublin",
    first: "June Declan Noreen Eamon Bridie",
    last: "Marlow Tibbs Fernley Pockett",
    street: "Sample Teapot Row",
    city: "Dublin",
    postcode: "D01 F5P2",
  },
  FR: {
    locale: "fr-FR",
    timezone: "Europe/Paris",
    first: "Odette Marcel Yvette Gaston Colette",
    last: "Marlou Tibaudet Fernelle Poquet",
    street: "rue de la Théière Exemple",
    city: "Paris",
    postcode: "75008",
  },
  DE: {
    locale: "de-DE",
    timezone: "Europe/Berlin",
    first: "Helga Günter Ilse Horst Renate",
    last: "Marlau Tibbe Fernling Pockner",
    street: "Musterteekannenweg",
    city: "Berlin",
    postcode: "10115",
  },
  ES: {
    locale: "es-ES",
    timezone: "Europe/Madrid",
    first: "Pilar Manolo Carmen Paco Rosario",
    last: "Marlo Tibero Fernal Poqueta",
    street: "calle de la Tetera Ejemplo",
    city: "Madrid",
    postcode: "28013",
  },
  IT: {
    locale: "it-IT",
    timezone: "Europe/Rome",
    first: "Rosa Aldo Franca Bruno Ines",
    last: "Marlotti Tibaldini Fernelli Pocchetti",
    street: "via della Teiera Esempio",
    city: "Roma",
    postcode: "00187",
  },
  NL: {
    locale: "nl-NL",
    timezone: "Europe/Amsterdam",
    first: "Truus Henk Riet Kees Willy",
    last: "Marlouw Tibbema Fernhout Pokkeling",
    street: "Voorbeeldtheepotlaan",
    city: "Amsterdam",
    postcode: "1012 JS",
  },
  NG: {
    locale: "en-NG",
    timezone: "Africa/Lagos",
    first: "June Sunday Comfort Friday Patience",
    last: "Marlowade Tibson Fernola Pockbari",
    street: "Sample Teapot Close",
    city: "Lagos",
    postcode: "100001",
  },
  IN: {
    locale: "en-IN",
    timezone: "Asia/Kolkata",
    first: "Juni Mohan Sarla Dinesh Usha",
    last: "Marlowala Tibrani Fernekar Pocketji",
    street: "Sample Teapot Marg",
    city: "New Delhi",
    postcode: "110001",
  },
};

export interface PersonaOptions {
  country: Country;
  /** A domain we control, or one reserved for examples, so no one else ever gets the mail. */
  emailDomain: string;
  /** A mailbox that really works. The person is then named after it. */
  email?: string | null;
  now?: Date;
}

/** Makes up one person. The result is stored with the run, so the replay shows what was typed. */
export function makePersona(options: PersonaOptions): Persona {
  const { country, emailDomain, email, now = new Date() } = options;
  const place = PLACES[country];
  const pick = (words: string) => {
    const list = words.split(" ");
    return list[randomInt(list.length)] ?? words;
  };
  const digits = (count: number) =>
    Array.from({ length: count }, () => String(randomInt(10))).join("");

  const known = /^([a-z]+)\.([a-z]+)\d*@/.exec(email ?? "")?.slice(1);
  const [firstName = pick(place.first), lastName = pick(place.last)] =
    known?.map((name) => name.charAt(0).toUpperCase() + name.slice(1)) ?? [];
  const plain = `${firstName}.${lastName}`
    .normalize("NFKD")
    .replace(/[^A-Za-z.]/g, "")
    .toLowerCase();
  const username = `${plain}${digits(4)}`;
  const card = TEST_CARDS[randomInt(TEST_CARDS.length)] ?? { number: "", codeLength: 3 };
  const born = new Date(Date.UTC(now.getUTCFullYear() - 58 - randomInt(20), randomInt(12), 1));
  born.setUTCDate(1 + randomInt(28));
  const expires = new Date(Date.UTC(now.getUTCFullYear() + 2, randomInt(12), 1));

  return Persona.parse({
    country,
    locale: place.locale,
    timezone: place.timezone,
    firstName,
    lastName,
    email: email ?? `${username}@${emailDomain}`,
    phone: reservedPhone(country, (max) => randomInt(max)),
    street: `${2 + randomInt(90)} ${place.street}`,
    city: place.city,
    postcode: place.postcode,
    dateOfBirth: born.toISOString().slice(0, 10),
    username,
    password: `Teapot-${lastName.normalize("NFKD").replace(/[^A-Za-z]/g, "")}-${digits(4)}`,
    card: {
      number: card.number,
      expiry: `${String(expires.getUTCMonth() + 1).padStart(2, "0")}/${String(expires.getUTCFullYear()).slice(2)}`,
      securityCode: digits(card.codeLength),
    },
    bankAccount: EXAMPLE_ACCOUNTS[country],
    nationalId: IMPOSSIBLE_IDS[country] ?? "000000000",
    oneTimeCode: digits(8),
    cryptoPhrase: TEST_CRYPTO_PHRASE,
  });
}
