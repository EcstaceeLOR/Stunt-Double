import { globSync, readFileSync } from "node:fs";
import type { Translation } from "@stunt-double/shared/translate";
import { expect, test } from "vitest";
import { collectTexts } from "./collect.ts";

const files = globSync("packages/shared/texts/*.json").map((file) => ({
  file,
  ...(JSON.parse(readFileSync(file, "utf8")) as Translation),
}));
const english = collectTexts();

test("finds the texts of pages, films and verdicts, and nothing for machines", () => {
  expect(english).toContain("Paste the message or link");
  expect(english).toContain("It asks for {0}.");
  expect(english).toContain("It was after {0}.");
  expect(english).toContain("Open the suspicious email and choose {0}. Don’t tap anything in it.");
  expect(english.filter((text) => /SELECT|https?:|^\W*$|_/.test(text))).toEqual([]);
});

test.each(files)("$file is in step with the code (npm run texts)", ({ texts }) => {
  expect(Object.keys(texts)).toEqual(english);
});

test.each(files)("$file keeps every hole, so that nothing gets lost", ({ texts }) => {
  const holes = (text: string) => (text.match(/\{\d+\}/g) ?? []).toSorted();
  for (const [text, to] of Object.entries(texts))
    for (const one of to === null ? [] : typeof to === "string" ? [to] : Object.values(to))
      expect(holes(one), text).toEqual(holes(text));
});
