import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type Say, type Translation, translator } from "@stunt-double/shared/translate";
import type { Context } from "hono";
import { getCookie } from "hono/cookie";

const FOLDER = join(import.meta.dirname, "../../../../packages/shared/texts");
const known = new Map<string, Say>([["en", (text) => text]]);

/** For what is written on Home and read elsewhere, such as a notification. */
export function sayIn(language: string): Say {
  let say = known.get(language);
  if (!say) {
    const { texts, direction } = JSON.parse(
      readFileSync(join(FOLDER, `${language}.json`), "utf8"),
    ) as Translation;
    say = translator(language, texts, direction);
    known.set(language, say);
  }
  return say;
}

/** The language of the page that asks. The page itself wrote it into this cookie. */
export function languageOf(c: Context): string {
  const wanted = getCookie(c, "language") ?? "en";
  return /^[a-z]{2,3}(-\w{2,8})?$/.test(wanted) && existsSync(join(FOLDER, `${wanted}.json`))
    ? wanted
    : "en";
}

/** What Claude is told to write in, such as “Spanish”. Null for English. */
export const nameOf = (language: string): string | null =>
  language === "en"
    ? null
    : (new Intl.DisplayNames("en", { type: "language" }).of(language) ?? null);
