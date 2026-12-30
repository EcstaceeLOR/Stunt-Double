import { existsSync, globSync, readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import type { Translation } from "@stunt-double/shared/translate";
import { collectTexts } from "./collect.ts";

/**
 * Brings every translation in step with the texts in the code: new ones are added without a
 * translation, and those that are gone are taken out. `npm run texts -- pl Polski` starts a new one.
 */
const FOLDER = "packages/shared/texts";
const english = collectTexts();
const [code, name] = process.argv.slice(2);
if (code && name && !existsSync(`${FOLDER}/${code}.json`)) {
  const { textInfo } = new Intl.Locale(code) as Intl.Locale & { textInfo?: { direction: "rtl" } };
  const fresh: Translation = {
    ...{ name, direction: textInfo?.direction ?? "ltr", checkedBy: null, texts: {} },
  };
  writeFileSync(`${FOLDER}/${code}.json`, JSON.stringify(fresh));
}

for (const file of globSync(`${FOLDER}/*.json`)) {
  const { texts, ...about } = JSON.parse(readFileSync(file, "utf8")) as Translation;
  const now = Object.fromEntries(english.map((text) => [text, texts[text] ?? null]));
  writeFileSync(file, `${JSON.stringify({ ...about, texts: now }, null, 2)}\n`);
  const missing = Object.values(now).filter((text) => text === null).length;
  console.log(
    `${basename(file)}: ${english.length - missing} of ${english.length} texts translated${about.checkedBy ? "" : ", not checked by a speaker yet, so not offered"}`,
  );
}
