import { ORGANISATIONS } from "./official-sites.ts";

// Names that are words in their own right. "Target page" and "Apple pie" are about something else.
const WORDS = new Set(
  `Amazon Apple Argos Chase Halifax Ledger Medicare Nationwide Norton Sky Steam Target Telegram Three
  Wise`.split(/\s+/),
);
// People need a visa for travelling far more often than a page pretends to be Visa.
const NEVER = new Set(["Visa"]);

/** What only the company itself, or someone pretending to be it, puts after its name. */
const ITS_OWN =
  "accounts?|id|bank|banking|billing|customers?|login|log[ -]?in|sign[ -]?in|prime|pay|security|support|wallet";

const escaped = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Whole words only, so that "Pineapple" is not Apple. */
const whole = (inner: string, flags: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${inner})(?![\\p{L}\\p{N}])`, flags);

const PATTERNS = ORGANISATIONS.filter(({ name }) => !NEVER.has(name)).map(({ name }) => {
  const plain = escaped(name);
  if (WORDS.has(name)) {
    const its = `(?:${plain}|${escaped(name.toUpperCase())})`;
    // Either the name stands alone between the dividers of a title, or it is used like a name.
    const alone = `(?<=^|[|:·•»–—]\\s*|\\s-\\s+)${its}(?=\\s*(?:$|[|:·•»–—]|\\s-\\s))`;
    const used = `${its} (?i:${ITS_OWN})|(?i:in to|welcome to|with) (?:[Yy]our )?${its}$`;
    return { name, pattern: new RegExp(`${alone}|${whole(used, "u").source}`, "u") };
  }
  // "Pop ups" is not UPS, but nobody writes "royal mail" and means something else.
  const initials = name.length < 4 && name === name.toUpperCase();
  return { name, pattern: whole(plain, initials ? "u" : "iu") };
});

/** The well-known organisation that a page's title claims to be from, or null. */
export const organisationNamed = (title: string): string | null =>
  PATTERNS.find(({ pattern }) => pattern.test(title.trim()))?.name ?? null;
