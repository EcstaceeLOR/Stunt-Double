import { readFileSync } from "node:fs";
import type { CaseView } from "@stunt-double/shared";
import { practiceAddress } from "@stunt-double/shared/practice";
import type { Translation } from "@stunt-double/shared/translate";
import type { Page } from "playwright-core";
import { afterAll, beforeAll, expect, test } from "vitest";
import { collectTexts } from "../../../../scripts/texts/collect.ts";
import { objections, openSite, type Site } from "../testing.ts";

let site: Site;
beforeAll(async () => {
  site = await openSite();
}, 60_000);
afterAll(() => site.close(), 30_000);

const file = (code: string) =>
  JSON.parse(readFileSync(`packages/shared/texts/${code}.json`, "utf8")) as Translation;
/** Stands in for a language: every text of ours, in brackets that nobody else uses. */
const BRACKETS: Translation = {
  ...file("es"),
  texts: Object.fromEntries(collectTexts().map((text) => [text, `⟦${text}⟧`])),
};

/** A new visitor with a link to try a language. */
async function openIn(path: string, translation?: Translation, language = "es") {
  const { page, problems } = await site.open();
  if (translation)
    await page.route(`**/assets/${language}-*.json`, (route) =>
      route.fulfill({ json: translation }),
    );
  await page.goto(`${site.address}${path}?language=${language}`);
  await page.locator("h1").waitFor();
  return { page, problems };
}

/** Words of ours that no translation can reach, because they aren’t in brackets. */
const leftOver = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const foreign = '[translate="no"], script, style';
    const found = new Set<string>();
    const words = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = words.nextNode(); node; node = words.nextNode()) {
      const [text, parent] = [node.textContent ?? "", node.parentElement];
      if (!/\p{L}{2}/u.test(text) || parent?.closest(foreign)) continue;
      const block = parent?.closest("p, li, h1, h2, h3, button, label, dt, dd, legend") ?? parent;
      if (!block?.textContent.includes("⟦")) found.add(text);
    }
    for (const name of ["aria-label", "aria-valuetext", "placeholder", "alt", "title"])
      for (const element of document.body.querySelectorAll(`[${name}]`)) {
        const text = element.getAttribute(name) ?? "";
        if (/\p{L}{2}/u.test(text) && !text.includes("⟦") && !element.closest(foreign))
          found.add(`${name}: ${text}`);
      }
    return [...found];
  });

test("every text on every page can be translated", async () => {
  const left = await Promise.all(
    ["", "phone", "settings", "privacy", "visits", "circles"].map(async (path) => {
      const { page, problems } = await openIn(path, BRACKETS);
      await page.locator("main p").first().waitFor();
      const found = await leftOver(page);
      await page.context().close();
      return [...found, ...problems].map((text) => `/${path}: ${text}`);
    }),
  );
  expect(left.flat()).toEqual([]);
}, 60_000);

test("a scam in one language is explained in another, from the film to the verdict", async () => {
  const { page, problems } = await openIn("", BRACKETS);
  const started = await page.evaluate(async (text) => {
    const headers = { "content-type": "application/json" };
    const body = JSON.stringify({ text });
    return (await (await fetch("/api/cases", { method: "POST", headers, body })).json()) as unknown;
  }, practiceAddress("parcel-fee"));
  await page.goto(`${site.address}case/${(started as CaseView).id}`);
  await page.getByRole("heading", { name: /⟦This is a scam⟧/ }).waitFor({ timeout: 60_000 });
  await page.getByRole("button", { name: "Make the evidence file" }).click();
  await page.getByRole("button", { name: "Take it back" }).waitFor();
  expect(await leftOver(page)).toEqual([]);
  // Whoever gets the link reads it in a language of their own.
  await page.goto(`${site.address}visits`);
  await page.getByRole("heading", { name: /⟦This is a scam⟧/ }).waitFor();
  expect(await leftOver(page)).toEqual([]);
  expect(problems).toEqual([]);
}, 90_000);

test("Arabic goes from right to left, and says that no speaker has read it yet", async () => {
  const { page, problems } = await openIn("settings", undefined, "ar");
  const { texts } = file("ar");
  const unread = "No fluent speaker has read this translation yet, so it may have mistakes.";
  await page.getByText(texts[unread] as string).waitFor();
  const { direction, lang } = await page.evaluate(() => {
    const root = document.documentElement;
    return { direction: getComputedStyle(root).direction, lang: root.lang };
  });
  expect({ direction, lang }).toEqual({ direction: "rtl", lang: "ar" });
  const width = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(await width()).toBeLessThanOrEqual(0);
  expect(await objections(page)).toEqual([]);
  // It stays, and there is always a way back.
  await page.goto(`${site.address}settings`);
  await page
    .getByText(texts["Settings"] as string)
    .first()
    .waitFor();
  await page.getByRole("button", { name: "English" }).click();
  await page.getByRole("heading", { name: "Settings" }).waitFor();
  expect(problems).toEqual([]);
}, 40_000);

test("nobody is offered a language that no speaker has read", async () => {
  const { page } = await site.open({ locale: "es-ES" });
  expect(await page.evaluate(() => document.documentElement.lang)).toBe("en");
  const offered = ["es", "ar", "pcm"].filter((code) => file(code).checkedBy !== null);
  expect(await page.getByRole("group", { name: "Language" }).count()).toBe(offered.length && 1);
});
