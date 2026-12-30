import type { LinkCheck } from "@stunt-double/shared";
import { checkLink, findLinks, officialOwner } from "../links/check-link.ts";
import type { Letter, MailFile } from "./agentmail.ts";
import { readLayout } from "./layout.ts";

const ADDRESS = /^(?:[^<>]*<)?([^\s<>@,;:"]+@[^\s<>@,;:"]+\.[^\s<>@,;:"]+)>?\s*$/;
const addressIn = (name: string): string | null =>
  ADDRESS.exec(name)?.[1]?.toLowerCase().trim() ?? null;
const domainOf = (address: string): string => address.slice(address.lastIndexOf("@") + 1);
/** `mail.example.com` signs for `example.com`, and the other way round. */
const sameHouse = (a: string, b: string): boolean =>
  a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`);

/**
 * Who an answer may go to, or why nobody gets one. Anybody can write any name on an email, so an
 * answer to a name that wasn’t checked would land with somebody who never wrote to us.
 */
export function senderOf(letter: Letter, ours: string): { sender: string } | { ignored: string } {
  const { checks, headers } = letter;
  const sender = addressIn(letter.from);
  if (!sender) return { ignored: "its sender can’t be read" };
  if (sender === ours.toLowerCase()) return { ignored: "it came from ourselves" };
  // Mail that is passed on by itself still has the name of whoever wrote it. That’s the scammer.
  if (checks.passedOnBy) return { ignored: "it was passed on by a machine" };
  if (!letter.to.some((name) => addressIn(name) === ours.toLowerCase()))
    return { ignored: "it wasn’t sent to us" };
  const { "auto-submitted": automatic = "no", precedence = "" } = headers;
  const byMachine =
    automatic.trim().toLowerCase() !== "no" ||
    /bulk|list|junk/i.test(precedence) ||
    "list-id" in headers ||
    "list-unsubscribe" in headers;
  if (byMachine) return { ignored: "it was sent by a machine" };
  const signed =
    checks.dkim === "pass" &&
    checks.dkimDomain !== undefined &&
    sameHouse(checks.dkimDomain.toLowerCase(), domainOf(sender));
  if (checks.dmarc !== "pass" && !(signed && checks.dmarc !== "fail"))
    return { ignored: "nothing proves who sent it" };
  return { sender };
}

/** Where everybody has an address of their own. Anywhere else, one owner can make any number. */
const FOR_EVERYONE =
  /^(gmail|googlemail|outlook|hotmail|live|msn|yahoo|ymail|icloud|me|mac|aol|proton|protonmail|gmx|web|mail)\.[a-z.]+$/;
/** Everyone who counts as one crowd for the limits. */
export const crowdOf = (sender: string): string =>
  FOR_EVERYONE.test(domainOf(sender)) ? sender : domainOf(sender);

/** The one thing that can be asked for in an answer. */
export const wantsDeleting = ({ newText, text }: Letter): boolean =>
  /^\W*(please\s+)?delete(\s+(it|this|everything))?\W*(\n|$)/i.test((newText || text).trim());

const LONGEST_MESSAGE = 10_000;
const LONGEST_LAYOUT = 400_000;

/** Where the forwarded email begins. Above that, people put their own name and their own site. */
const FORWARDED =
  /--\s{0,9}(forwarded message|original message)|begin forwarded message|id="?(appendonsend|divRplyFwdMsg)|class="?gmail_quote/i;
function forwardedIn({ text, html }: Letter): { words: string; links: string[] } {
  const start = (all: string): number => Math.max(0, all.search(FORWARDED));
  const page = html.slice(0, LONGEST_LAYOUT);
  // The mark can be inside a tag, which has to stay whole.
  const cut = start(page);
  const tag = /^(id|class)/i.test(page.slice(cut, cut + 5)) ? page.lastIndexOf("<", cut) : cut;
  const layout = readLayout(page.slice(Math.max(0, tag)));
  return { words: text.trim() ? text.slice(start(text)) : layout.words, links: layout.links };
}

/** Without what nobody can see, and without the holes that a layout leaves behind. */
const tidy = (words: string): string =>
  words
    .slice(0, 4 * LONGEST_MESSAGE)
    .replace(/\p{Cf}/gu, "")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, LONGEST_MESSAGE);

/** The forwarded words, without anything that an email can hide in its layout. */
export const messageIn = (letter: Letter): string => tidy(forwardedIn(letter).words);

/** All words of an email that was written to somebody here. */
export const wordsIn = ({ text, html }: Letter): string =>
  tidy(text.trim() ? text : readLayout(html.slice(0, LONGEST_LAYOUT)).words);

/** Everywhere that an email wants somebody to go. */
export const linksBehind = (letter: Letter): string[] => [
  ...new Set([
    ...readLayout(letter.html.slice(0, LONGEST_LAYOUT)).links,
    ...findLinks(wordsIn(letter)),
  ]),
];

/**
 * Every link in the forwarded part, the likeliest trap first. In an email the button shows words
 * and the address is behind them, so the layout is read as well.
 */
export function linksIn(letter: Letter, site: string): string[] {
  const own = new URL(site).hostname;
  const seen = new Map<string, { link: string; rank: number }>();
  for (const link of [
    ...forwardedIn(letter).links.slice(0, 200),
    ...findLinks(messageIn(letter)),
  ]) {
    const check = checkLink(link);
    const key = check.decision === "refuse" ? link : check.url;
    if (seen.has(key) || (check.decision !== "refuse" && check.host === own)) continue;
    seen.set(key, { link, rank: rankOf(check) });
  }
  return [...seen.values()].sort((a, b) => a.rank - b.rank).map(({ link }) => link);
}

/** A copied email is full of links to the real company. The trap is the one that isn’t. */
function rankOf(check: LinkCheck): number {
  if (check.decision === "refuse") return 3;
  if (officialOwner(check.host)) return 2;
  return check.decision === "ask" ? 1 : 0;
}

/** A screenshot that we could read. */
export const pictureIn = ({ files }: Letter, most: number): MailFile | undefined =>
  files.find(({ type, bytes }) => /^image\/(png|jpe?g)$/.test(type) && bytes <= most);

/** Names of files, written so that no mail program makes a link of them. */
export const filesIn = ({ files }: Letter): string[] =>
  files.slice(0, 10).map(({ name }) => {
    const [, first = name, ending] = /^(.*)\.([a-z\d]{1,8})$/i.exec(name) ?? [];
    const words = first.replace(/[^\p{L}\p{N} _-]+/gu, " ").trim();
    return `${words.slice(0, 60) || "a file"}${ending ? ` (${ending.toLowerCase()})` : ""}`;
  });
