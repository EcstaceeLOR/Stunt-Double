import { domainToUnicode } from "node:url";
import { ORGANISATIONS } from "./official-sites.ts";

// Letters from other alphabets that look the same as Latin ones, and digits used in their place.
const LOOKS_LIKE: Record<string, string> = Object.fromEntries(
  Object.entries({
    a: "аα4@",
    b: "ьв",
    c: "сϲ",
    d: "ԁ",
    e: "еε3",
    g: "ɡ",
    h: "һн",
    j: "ј",
    k: "кκ",
    l: "iіıι1|ӏ",
    m: "мм",
    n: "пη",
    o: "оο0ӧ",
    p: "рρ",
    q: "ԛ",
    s: "ѕ5",
    t: "тτ",
    u: "υцս",
    v: "ѵν",
    w: "ԝω",
    x: "хχ",
    y: "уγ",
    z: "ᴢ",
  }).flatMap(([latin, twins]) => Array.from(twins, (twin) => [twin, latin])),
);

/** Reduces text to what it looks like at a glance, so `pаypa1` and `paypal` come out the same. */
export function glance(text: string): string {
  return Array.from(text.toLowerCase().normalize("NFKD"))
    .filter((char) => !/\p{Mark}/u.test(char))
    .map((char) => LOOKS_LIKE[char] ?? char)
    .join("")
    .replaceAll("rn", "m")
    .replaceAll("vv", "w");
}

// Names that are also everyday words or very short. Alone they prove nothing.
const EVERYDAY = new Set(
  `apple target chase wise sky three visa cash live office outlook access ledger norton steam ee o2
  bt ups ing dpd dhl uba mtn sbi anz tsb irs nhs ey citi kuda evri fb wa three poste correos ameli
  zelle messenger octopus halifax nationwide medicare discover argos booking sunpass`.split(/\s+/),
);

const LURES = new Set(
  // Words that dress an address up as a task to finish.
  `account accounts alert alerts app auth billing bill bonus cancel card care claim client code
  confirm customer customs delivery dispatch fee gift giveaway help helpdesk id identity info invoice
  login logon mail member my notice notification online order orders parcel pay payment payments pin
  portal post prize protect recover recovery redelivery refund refunds renew reschedule reset reward
  rewards safe secure security service services shipping signin support tax ticket toll track tracking
  transfer uk unlock update updates us user validate verification verify wallet web`
    .split(/\s+/)
    .map(glance),
);

interface Name {
  organisation: string;
  raw: string;
  glance: string;
  everyday: boolean;
}

const NAMES: Name[] = ORGANISATIONS.flatMap(({ name, sites }) => {
  const labels = new Set(sites.map((site) => site.split(".")[0] ?? ""));
  return [...labels]
    .filter((raw) => raw.length > 1 && !["amzn", "me", "fb", "wa"].includes(raw))
    .map((raw) => ({
      organisation: name,
      raw,
      glance: glance(raw),
      everyday: EVERYDAY.has(raw) || raw.length < 4,
    }));
});

// Country endings that anyone can buy and that scams use as if they were general ones.
const OPEN_ENDINGS = new Set(
  "co cc me io tk ml ga cf gq ws to ly pw su la vc sh ai is ru cn".split(" "),
);

export interface HostParts {
  /** The whole host, as sent over the network. */
  host: string;
  /** The label someone registered, such as `paypal-secure`. */
  label: string;
  /** The ending it was registered under, such as `co.uk` or `github.io`. */
  ending: string;
}

/** The organisation this address is dressed up as, or null. The caller has ruled out real sites. */
export function imitates({ host, label, ending }: HostParts): string | null {
  const raw = domainToUnicode(label) || label;
  const seen = glance(raw);

  const same = NAMES.find((name) => name.glance === seen);
  if (same) {
    const disguised = raw !== same.raw;
    // A plain name under a country ending is more likely a branch we have not listed.
    const country = ending.split(".").at(-1) ?? "";
    const maybeBranch = country.length === 2 && !OPEN_ENDINGS.has(country);
    if (disguised || (!same.everyday && !maybeBranch)) return same.organisation;
  }

  // The real address used as decoration in front: paypal.com.example.net
  const before = domainToUnicode(host).slice(0, -(ending.length + 1));
  const front = `.${before}.`;
  for (const { name, sites } of ORGANISATIONS) {
    if (sites.some((site) => front.includes(`.${site}.`) || front.includes(`.${site}-`)))
      return name;
  }

  const words = before.split(/[.\-_]/).map((word) => ({ raw: word, seen: glance(word) }));
  const hasLure = words.some((word) => LURES.has(word.seen));
  for (const name of NAMES) {
    const named = words.find((word) => word.seen === name.glance);
    // An address with "visa" in it is nearly always about travelling.
    if (named?.raw === "visa") continue;
    if (named && (words.length > 1 || named.raw !== name.raw) && (!name.everyday || hasLure))
      return name.organisation;
    if (name.everyday) continue;
    // Run together with a bait word: paypalsecure, myhsbcaccount
    for (const { seen: word } of words) {
      if (!word.includes(name.glance) || word === name.glance) continue;
      const rest = word.split(name.glance).filter(Boolean);
      if (name.glance.length >= 7 || rest.every((part) => LURES.has(part) || part.length <= 2))
        return name.organisation;
    }
  }

  const near = NAMES.find((name) => !name.everyday && isOneSlipFrom(seen, name.glance));
  return near?.organisation ?? null;
}

/**
 * One wrong letter, or two swapped. A missing or extra letter counts only in longer names, because
 * short ones land on real words: `revolt` is not a misspelt `revolut`.
 */
function isOneSlipFrom(seen: string, name: string): boolean {
  const extra = seen.length - name.length;
  if (seen === name || Math.abs(extra) > 1) return false;
  if (name.length < (extra === 0 ? 6 : extra === 1 ? 7 : 8)) return false;
  let start = 0;
  while (start < seen.length && seen[start] === name[start]) start++;
  const a = seen.slice(start);
  const b = name.slice(start);
  if (extra === 1) return a.slice(1) === b;
  if (extra === -1) return a === b.slice(1);
  const swapped = a[0] === b[1] && a[1] === b[0] && a.slice(2) === b.slice(2);
  return swapped || a.slice(1) === b.slice(1);
}
