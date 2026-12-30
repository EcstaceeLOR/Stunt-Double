/** A translated text, or one for each grammatical number of the first number in it. */
export type Translated = string | Partial<Record<Intl.LDMLPluralRule, string>>;

/** One file in `texts/`. Adding a language takes nothing else. */
export interface Translation {
  /** What its speakers call it. */
  name: string;
  direction: "ltr" | "rtl";
  /** The fluent speaker who read all of it. Until there is one, nobody is offered it. */
  checkedBy: string | null;
  /** By their English words. A text without a translation stays English. */
  texts: Record<string, Translated | null>;
}

/** Says an English text in another language, or leaves it as it is. */
export type Say = (text: string) => string;

const HOLES = /\{(\d+)\}/g;
/** A name or a list can fill a hole, but never the end of one sentence and the start of the next. */
const FILLING = String.raw`((?:(?![.!?…]\s+[\p{Lu}\p{Co}]).)*?)`;
/** Between two sentences. */
const BREAK = /(?<=[.!?…])(\s+)(?=[\p{Lu}\p{Co}“"\d])/u;
const LETTERS = /\p{L}/u;
/** Private characters stand for elements of a page. */
const ASIDE = /^[\s\p{Co}]+|[\s\p{Co}]+$/gu;
const REMEMBERED = 2000;
/** Nothing of ours is longer. Pages and emails of others may be, and could be built to be slow. */
const LONGEST = 1500;
/** No text of ours has more sentences than this. */
const MOST_SENTENCES = 6;

const escaped = (words: string): string => words.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");

interface Pattern {
  shape: RegExp;
  length: number;
  /** Such as “{0} and {1}”, which fits nearly everything. */
  loose: boolean;
  /** Holes in quotation marks have the words of a page, which are said as they were there. */
  quoted: boolean[];
  to: Translated;
}

/** Makes sense of texts that were put together from others, such as a line of a film. */
export function translator(
  code: string,
  texts: Translation["texts"],
  direction: Translation["direction"] = "ltr",
): Say {
  const plurals = new Intl.PluralRules(code);
  const whole = new Map<string, Translated>();
  const patterns: Pattern[] = [];
  for (const [text, to] of Object.entries(texts)) {
    if (to === null) continue;
    const between = text.split(/\{\d+\}/);
    if (between.length === 1) {
      whole.set(text, to);
      continue;
    }
    const length = between.join("").trim().length;
    patterns.push({
      shape: new RegExp(`^${between.map((words) => escaped(words)).join(FILLING)}$`, "su"),
      length,
      loose: between[0] === "" && between.at(-1) === "" && length < 5,
      quoted: between.map((words) => words.endsWith("“")),
      to,
    });
  }
  patterns.sort((a, b) => b.length - a.length);

  const write = (to: Translated, parts: string[]): string => {
    const count = parts.find((part) => /^\d+$/.test(part));
    const text =
      typeof to === "string" ? to : (to[plurals.select(Number(count))] ?? to.other ?? "");
    return text.replace(HOLES, (_, hole: string) => parts[Number(hole)] ?? "");
  };

  /** Without this, “0300 123 2040” would turn into “2040 123 0300” in an Arabic sentence. */
  const apart = (part: string): string =>
    direction === "rtl" && /\p{Script=Latin}|\d\D+\d/u.test(part) && !/\p{Co}/u.test(part)
      ? `\u2068${part}\u2069`
      : part;

  /** Null if there are no words for it. */
  const find = (raw: string, depth: number): string | null => {
    const text = raw.trim();
    if (!LETTERS.test(text) || depth > 5) return null;
    const own = whole.get(text);
    if (own !== undefined) return raw.replace(text, () => write(own, []));
    for (const { shape, loose, quoted, to } of patterns) {
      const parts = shape.exec(text)?.slice(1);
      if (!parts) continue;
      const said = parts.map((part, n) => (quoted[n] ? null : find(part, depth + 1)));
      if (loose && said.some((part, n) => part === null && LETTERS.test(parts[n] ?? ""))) continue;
      const filled = parts.map((part, n) => said[n] ?? apart(part));
      return raw.replace(text, () => write(to, filled));
    }
    // Labels become sentences, such as the name of a verdict.
    if (/[^.]\.$/.test(text)) {
      const label = whole.get(text.slice(0, -1));
      if (label !== undefined) return raw.replace(text, () => `${write(label, [])}.`);
    }
    // An icon or a button beside the words, which stays where it is.
    const bare = text.replace(ASIDE, "");
    if (bare !== text) {
      const said = find(bare, depth + 1);
      if (said !== null) return raw.replace(bare, () => said);
    }
    return depth === 0 ? inSentences(raw) : null;
  };

  /** As many sentences at a time as there are words for, because that’s how they were written. */
  const inSentences = (text: string): string | null => {
    const parts = text.split(BREAK);
    if (parts.length === 1) return null;
    let out = "";
    let found = false;
    for (let from = 0; from < parts.length;) {
      let to = Math.min(parts.length, from + 2 * MOST_SENTENCES - 1);
      if ((to - from) % 2 === 0) to -= 1;
      let said: string | null = null;
      for (; to > from; to -= 2) {
        said = find(parts.slice(from, to).join(""), 1);
        if (said !== null) break;
      }
      found ||= said !== null;
      if (said === null) to = from + 1;
      out += (said ?? parts[from] ?? "") + (parts[to] ?? "");
      from = to + 1;
    }
    return found ? out : null;
  };

  const known = new Map<string, string>();
  return (text) => {
    if (text.length > LONGEST) return text;
    let said = known.get(text);
    if (said === undefined) {
      said = find(text, 0) ?? text;
      if (known.size > REMEMBERED) known.clear();
      known.set(text, said);
    }
    return said;
  };
}
