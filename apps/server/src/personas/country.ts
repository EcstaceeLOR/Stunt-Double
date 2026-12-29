import type { Country } from "@stunt-double/shared";

const ENDINGS: Record<string, Country> = {
  uk: "GB",
  ca: "CA",
  au: "AU",
  ie: "IE",
  fr: "FR",
  de: "DE",
  es: "ES",
  it: "IT",
  nl: "NL",
  ng: "NG",
  in: "IN",
  us: "US",
  gov: "US",
};

// Names, money and words that give away who a message was written for. Most telling first.
const CLUES: [Country, RegExp][] = [
  [
    "GB",
    /£|\b(royal ?mail|hmrc|evri|dvla|nhs|natwest|barclays|lloyds|halifax|monzo|tv licen[cs]|congestion charge)\b/i,
  ],
  ["NG", /₦|\b(naira|gtbank|zenith bank|opay|palmpay|bvn|jumia|firstbank)\b/i],
  ["IN", /₹|\b(aadhaar|sbi|hdfc|icici|upi|kyc|india post|paytm)\b/i],
  ["AU", /\b(auspost|australia post|mygov|centrelink|linkt|commbank|westpac|ato)\b/i],
  ["CA", /\b(canada post|interac|cra|service canada|scotiabank)\b/i],
  ["US", /\b(usps|irs|ssn|e-?zpass|sunpass|medicare|zelle|venmo|social security|zip code)\b/i],
  ["IE", /\b(an ?post|revenue\.ie|eflow|eir|aib)\b/i],
  ["FR", /\b(colis|livraison|ameli|chronopost|la poste|impots|vignette|votre)\b/i],
  ["DE", /\b(paket|sendung|zoll|sparkasse|ihre?|konto|deutsche post)\b/i],
  ["ES", /\b(correos|paquete|env[ií]o|hacienda|dgt|su cuenta)\b/i],
  ["IT", /\b(poste italiane|pacco|spedizione|inps|il tuo)\b/i],
  ["NL", /\b(postnl|pakket|bezorg\w*|digid|uw rekening)\b/i],
];

/** Who the message seems to be aimed at, so the Double turns up as a believable target. */
export function likelyCountry(link: { host: string }, message: string | null): Country {
  const ending = link.host.split(".").at(-1) ?? "";
  if (ENDINGS[ending]) return ENDINGS[ending];
  const text = `${message ?? ""} ${link.host.replace(/[.-]/g, " ")}`;
  return CLUES.find(([, clue]) => clue.test(text))?.[0] ?? "GB";
}
