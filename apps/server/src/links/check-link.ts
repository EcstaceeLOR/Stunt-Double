import { domainToUnicode } from "node:url";
import { isIP } from "node:net";
import { parse } from "tldts";
import type { LinkCheck, LinkRefusal } from "@stunt-double/shared";
import { isLocalName, isPublicAddress } from "@stunt-double/shared/addresses";
import { imitates } from "./imitation.ts";
import {
  OPEN_TO_POSTS,
  ORGANISATIONS,
  PAGE_BUILDERS,
  RESTRICTED_ENDINGS,
  SHORTENERS,
} from "./official-sites.ts";
import { concernsIn } from "./concerns.ts";
import { personalDetailsIn } from "./personal-details.ts";

const MAX_LENGTH = 4096;
const MAX_NESTING = 4;

const REFUSALS: Record<LinkRefusal, string> = {
  not_a_link: "That doesn’t look like a link.",
  not_a_web_link: "That isn’t a web link, so there’s nothing for the Double to open.",
  private_address: "That address is inside a private network, not on the public internet.",
  unusual_port: "That address uses an unusual port, which the Double doesn’t visit.",
  unknown_domain: "That address doesn’t end in a real domain name. Check it was copied in full.",
  too_long: "That link is too long to check.",
};
const refuse = (reason: LinkRefusal): LinkCheck => ({
  decision: "refuse",
  reason,
  message: REFUSALS[reason],
});

/** Everything that can be learned from a link without opening it. Makes no network requests. */
export function checkLink(input: string): LinkCheck {
  return check(input, 0);
}

function check(input: string, depth: number): LinkCheck {
  const url = readAddress(input);
  if (typeof url === "string") return refuse(url);
  const inside = depth < MAX_NESTING ? addressInside(url) : null;
  if (inside?.wrapper) return check(inside.address, depth + 1);

  const host = url.hostname.replace(/\.$/, "");
  const bare = host.replace(/^\[|\]$/g, "");
  const numeric = isIP(bare) !== 0;
  if (numeric ? !isPublicAddress(bare) : isLocalName(host)) return refuse("private_address");
  if (url.port !== "") return refuse("unusual_port");

  const parts = parse(host, { allowPrivateDomains: true });
  if (!numeric && (!parts.domain || !(parts.isIcann || parts.isPrivate)))
    return refuse("unknown_domain");
  const site = parts.domain ?? bare;

  const nested = inside ? check(inside.address, depth + 1) : null;
  // A public page that hands visitors to a private address is attacking whoever opens it.
  if (nested?.decision === "refuse" && nested.reason === "private_address") return nested;

  const official = numeric ? null : officialOwner(host);
  const concerns = concernsIn(url);
  if (nested && nested.decision !== "refuse") {
    for (const concern of nested.concerns)
      if (!concerns.some((known) => known.kind === concern.kind)) concerns.push(concern);
  }
  const personal = personalDetailsIn(url);

  return {
    decision: concerns.length > 0 ? "ask" : "go",
    url: url.href,
    host: domainToUnicode(host) || host,
    site: domainToUnicode(site) || site,
    concerns,
    official,
    imitates:
      official !== null || numeric
        ? null
        : imitates({
            host,
            label: parts.domainWithoutSuffix ?? "",
            ending: parts.publicSuffix ?? "",
          }),
    anyoneCanPost: [...PAGE_BUILDERS, ...OPEN_TO_POSTS].some((open) => belongsTo(host, open)),
    shortened: SHORTENERS.has(host.replace(/^www\./, "")),
    leadsTo: nested && nested.decision !== "refuse" ? nested.url : null,
    personalDetails: personal.kinds,
    withoutPersonalDetails: personal.cleaned,
  };
}

/** Turns whatever was pasted into one address, undoing the ways people and scammers disguise it. */
function readAddress(input: string): URL | LinkRefusal {
  const text = input
    // Invisible characters, which can hide a different address inside a normal-looking one.
    .replace(/[\p{Cf}\p{Cc}]/gu, "")
    .trim()
    .replace(/^[<("'“‘[]+|[>)"'”’\]]+$/g, "")
    .replace(/^h(xx|tt)p/i, "http")
    .replace(/\[(\.|dot)\]|\(dot\)/gi, ".");
  if (text.length > MAX_LENGTH) return "too_long";
  if (text === "" || /\s/.test(text)) return "not_a_link";

  const scheme = /^([a-z][a-z0-9+.-]*):(?!\d+(\/|$))/i.exec(text)?.[1]?.toLowerCase();
  if (scheme && scheme !== "http" && scheme !== "https") return "not_a_web_link";
  if (!scheme && !/[.:]/.test(text)) return "not_a_link";
  let url: URL;
  try {
    url = new URL(scheme ? text : `https://${text.replace(/^\/+/, "")}`);
  } catch {
    return "not_a_link";
  }
  // `https://paypal.com@example.net` goes to example.net. The part before the @ is only decoration.
  url.username = "";
  url.password = "";
  return url;
}

export const belongsTo = (host: string, site: string): boolean =>
  host === site || host.endsWith(`.${site}`);

/** The well-known organisation a real site belongs to, or null when it could be anyone's. */
export function officialOwner(host: string): string | null {
  if (PAGE_BUILDERS.some((builder) => belongsTo(host, builder))) return null;
  const known = ORGANISATIONS.find(({ sites }) => sites.some((site) => belongsTo(host, site)));
  if (known) return known.name;
  return RESTRICTED_ENDINGS.find(([ending]) => ending.test(host))?.[1] ?? null;
}

/** Whole words only, so that "Pineapple" is not Apple. */
const mentions = (text: string, name: string): boolean =>
  new RegExp(`(^|[^\\p{L}])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\p{L}]|$)`, "iu").test(
    text,
  );

/** The well-known organisation that a text names, or null. */
export const organisationNamed = (text: string): string | null =>
  ORGANISATIONS.find(({ name }) => mentions(text, name))?.name ?? null;

// Services that only pass visitors on. The address inside is the one that matters.
const WRAPPERS: { site: string; path: RegExp; keys: string[] }[] = [
  { site: "google.com", path: /^\/url$/, keys: ["q", "url"] },
  { site: "youtube.com", path: /^\/redirect$/, keys: ["q"] },
  { site: "l.facebook.com", path: /^\/l\.php$/, keys: ["u"] },
  { site: "lm.facebook.com", path: /^\/l\.php$/, keys: ["u"] },
  { site: "l.instagram.com", path: /^\//, keys: ["u"] },
  { site: "safelinks.protection.outlook.com", path: /^\//, keys: ["url"] },
  { site: "steamcommunity.com", path: /^\/linkfilter/, keys: ["u", "url"] },
  { site: "vk.com", path: /^\/away\.php$/, keys: ["to"] },
];

function addressInside(url: URL): { address: string; wrapper: boolean } | null {
  for (const { site, path, keys } of WRAPPERS) {
    if (!belongsTo(url.hostname, site) || !path.test(url.pathname)) continue;
    const address = keys.map((key) => url.searchParams.get(key)).find(Boolean);
    if (address) return { address, wrapper: true };
  }
  const defended = /^\/v3\/__(.+?)__;/.exec(url.pathname)?.[1];
  if (defended && belongsTo(url.hostname, "urldefense.com"))
    return { address: defended, wrapper: true };

  const candidates = [
    ...url.searchParams.values(),
    ...new URLSearchParams(url.hash.slice(1)).values(),
    /https?:\/{1,2}.+/i.exec(decode(url.pathname))?.[0] ?? "",
    url.hash.slice(1),
  ];
  for (const candidate of candidates) {
    const address = asAddress(candidate);
    if (address) return { address, wrapper: false };
  }
  return null;
}

/** Looks for an address in a value that may have been encoded more than once. */
function asAddress(value: string): string | null {
  let text = value;
  for (let round = 0; round < 3; round++) {
    if (/^https?:\/\/[^/]/i.test(text)) return text;
    if (/^\/\/[^/]+\.[^/]/.test(text)) return `https:${text}`;
    if (/^aHR0c[\w+/=-]+$/.test(text)) text = Buffer.from(text, "base64").toString("utf8");
    else text = decode(text);
  }
  return null;
}

function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** Finds the links in a pasted message, in the order they appear. */
export function findLinks(message: string): string[] {
  const text = message.replace(/[\p{Cf}]/gu, "");
  const found = text.match(
    /\bh(?:tt|xx)ps?:\/\/[^\s<>"“”]+|(?<![@\w.-])(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}(?::\d+)?(?:[/?#][^\s<>"“”]*)?/giu,
  );
  const links = (found ?? [])
    .map((link) => link.replace(/[.,;:!?'’)\]}]+$/, ""))
    .filter((link) => /^h(tt|xx)p/i.test(link) || parse(link).isIcann === true);
  return [...new Set(links)];
}
