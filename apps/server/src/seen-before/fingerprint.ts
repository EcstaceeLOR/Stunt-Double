import { createHash } from "node:crypto";
import { RequestedItem } from "@stunt-double/shared";
import { SITE_ADDRESS } from "@stunt-double/shared/site-address";
import { z } from "zod";
import type { VisitRecord } from "../signals/visit-record.ts";

/**
 * How a scam works, without its name, its address or a word of its text. Kits are used again on
 * hundreds of addresses with another logo on top, and these are the parts that stay the same.
 */
export const Fingerprint = z.object({
  /** A sketch of the wording, or null when there was too little of it. */
  wording: z.array(z.number()).nullable(),
  /** Everything it asked for, in the order in which it did. */
  asked: z.array(RequestedItem),
  /** The names of its pages, as numbers. */
  pages: z.array(z.number()),
});
export type Fingerprint = z.infer<typeof Fingerprint>;

const number = (text: string): number => createHash("sha256").update(text).digest().readUInt32LE();

// Languages that don't put spaces between words are taken letter by letter.
const WORDS =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]|[\p{L}\p{M}]+|\d+/gu;

const SKETCH_SIZE = 64;
const SEEDS = Array.from({ length: SKETCH_SIZE }, (_, n) => number(`seed ${n}`) | 1);
const LEAST_PHRASES = 20;

/**
 * Two sketches agree in about as many places as the texts have phrases in common, so they can be
 * compared without keeping the texts.
 */
function sketch(texts: string[]): number[] | null {
  const phrases = new Set<number>();
  for (const text of texts) {
    const words = text.toLowerCase().replace(SITE_ADDRESS, " ").match(WORDS) ?? [];
    const plain = words.map((word) => (/\d/.test(word) ? "0" : word));
    for (let n = 0; n + 3 <= plain.length; n++)
      phrases.add(number(plain.slice(n, n + 3).join(" ")));
  }
  if (phrases.size < LEAST_PHRASES) return null;
  return SEEDS.map((seed) => {
    let least = 0xffffffff;
    for (const phrase of phrases) {
      const mixed = Math.imul(phrase ^ seed, seed);
      least = Math.min(least, (mixed ^ (mixed >>> 15)) >>> 0);
    }
    return least;
  });
}

export function fingerprint({ pages, steps }: VisitRecord): Fingerprint {
  const names = pages.map(({ url }) => URL.parse(url)?.pathname ?? "/").filter((p) => p !== "/");
  return {
    wording: sketch([...new Set(pages.map(({ title, text }) => `${title} ${text}`))]),
    asked: [...new Set(steps.flatMap(({ requested }) => requested))],
    pages: [...new Set(names)].map(number),
  };
}

export const VECTOR_SIZE = 512;

/** The same as one long arrow, so that a search index can find others that point the same way. */
export function vectorOf({ wording, asked, pages }: Fingerprint): number[] {
  const vector = new Array<number>(VECTOR_SIZE).fill(0);
  const add = (feature: string, weight: number): void => {
    const hash = number(feature);
    const place = hash % VECTOR_SIZE;
    vector[place] = (vector[place] ?? 0) + (hash >>> 31 === 0 ? weight : -weight);
  };
  for (const [n, value] of wording?.entries() ?? []) add(`word ${n} ${value}`, 1);
  for (const [n, item] of asked.entries()) add(`asked ${n} ${item}`, 2);
  for (const page of pages) add(`page ${page}`, 3);
  // An arrow without a length points nowhere, and Pinecone refuses it.
  if (!vector.some(Boolean)) vector[0] = 1;
  return vector;
}

export type Trait = "words" | "order" | "pages";

const SOME_WORDS = 0.3;
const MOST_WORDS = 0.6;

/** What two scams have in common. Empty unless it is enough to say that they are related. */
export function sharedTraits(one: Fingerprint, other: Fingerprint): Trait[] {
  const same = one.wording?.filter((value, n) => value === other.wording?.[n]).length ?? 0;
  const words = same / SKETCH_SIZE;
  const order = one.asked.length >= 3 && one.asked.join() === other.asked.join();
  const common = one.pages.filter((page) => other.pages.includes(page)).length;
  const pages = common >= 2 && common * 2 >= Math.max(one.pages.length, other.pages.length);

  const traits: Trait[] = [];
  if (words >= SOME_WORDS) traits.push("words");
  if (order) traits.push("order");
  if (pages) traits.push("pages");
  return traits.length > 1 || words >= MOST_WORDS ? traits : [];
}
