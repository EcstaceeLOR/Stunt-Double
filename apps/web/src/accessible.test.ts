import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import type { AxeResults, RunOptions } from "axe-core";
import { chromium, type Page } from "playwright-core";
import { afterAll, beforeAll, expect, test } from "vitest";
import { openSite, type Site } from "./testing.ts";

let site: Site;
beforeAll(async () => {
  site = await openSite();
}, 60_000);
afterAll(() => site.close(), 30_000);

const axe = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const RULES = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

/** What the automatic checks object to, with the place it was found. */
async function objections(page: Page): Promise<string[]> {
  await page.evaluate(axe);
  const { violations } = await page.evaluate(
    (options: RunOptions) =>
      (globalThis as unknown as { axe: { run: (o: RunOptions) => Promise<AxeResults> } }).axe.run(
        options,
      ),
    { runOnly: { type: "tag", values: RULES }, resultTypes: ["violations"] } satisfies RunOptions,
  );
  return violations.flatMap(({ id, help, nodes }) =>
    nodes.map(({ target }) => `${page.url()} ${id}: ${help} (${target.join(" ")})`),
  );
}

async function sendTo(page: Page, trap: string): Promise<void> {
  await page.goto(site.address);
  await page.getByLabel("Message or link").fill(`https://${trap}.example.com/`);
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/case\//);
}
const verdict = (page: Page) =>
  page.getByRole("button", { name: "Check another message" }).waitFor({ timeout: 60_000 });

test.each(["light", "dark"] as const)(
  "the automatic checks find nothing wrong in a %s show",
  async (colorScheme) => {
    const { page } = await site.open({
      viewport: { width: 1280, height: 800 },
      colorScheme,
      // So that nothing is judged halfway through a jump.
      reducedMotion: "reduce",
    });
    const found: string[] = [];
    const check = async (): Promise<void> => void found.push(...(await objections(page)));

    await page.getByRole("button", { name: "Try one of our traps" }).click();
    await check();
    await sendTo(page, "parcel-fee");
    await page.getByText("Handed over so far").waitFor({ timeout: 40_000 });
    await check();
    await verdict(page);
    await page.getByText("Read the film instead").click();
    await page.getByRole("button", { name: "My card details" }).click();
    await check();
    await page.getByRole("link", { name: "Warn others" }).click();
    await page.getByRole("button", { name: "Make a link" }).click();
    await check();
    await page.goto(await page.getByLabel("Link to share").inputValue());
    await page.getByRole("heading", { name: "How we know" }).waitFor();
    await check();
    for (const path of [
      "visits",
      "phone",
      "settings",
      "privacy",
      "case/case_0000000000000000000000",
    ]) {
      await page.goto(site.address + path);
      await page.waitForTimeout(300);
      await check();
    }
    await page.goto(site.ownerLink);
    await page.getByRole("heading", { name: "The last visits" }).waitFor();
    await check();
    expect(found).toEqual([]);
  },
  120_000,
);

test("a message can be checked and understood with only a keyboard and a screen reader", async () => {
  const { page } = await site.open({ viewport: { width: 1280, height: 800 } });
  const at = () =>
    page.evaluate(() => {
      const { activeElement } = document;
      return activeElement?.getAttribute("aria-label") ?? activeElement?.textContent;
    });
  const tabTo = async (name: string): Promise<void> => {
    for (let n = 0; n < 40; n++) {
      if ((await at()) === name) return;
      await page.keyboard.press("Tab");
    }
    throw new Error(`Tab never got to ${name}. It ended at ${await at()}`);
  };
  // Everything a screen reader would have said by itself.
  await page.evaluate(() => {
    const said = ((window as unknown as { said: string[] }).said = [] as string[]);
    new MutationObserver((changes) => {
      for (const { target } of changes) {
        const live = (target.parentElement ?? (target as Element)).closest(
          "[aria-live], [role=status], [role=alert]",
        );
        if (live?.textContent) said.push(live.textContent);
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });

  await tabTo("Message or link");
  await page.keyboard.type("https://parcel-fee.example.com/");
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/case\//);
  // The new page starts at its title instead of nowhere.
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("H1");
  await verdict(page);
  expect(await page.title()).toBe("This is a scam | Stunt Double");
  const said = await page.evaluate(() => (window as unknown as { said: string[] }).said);
  expect(said.filter((line) => line.includes("card number")).length).toBeGreaterThan(0);
  expect(said.at(-1)).toMatch(/^This is a scam\.It was after /);

  // “Show me” takes the keyboard to the moment, and the slider says what happened there.
  await tabTo("Show me");
  await page.keyboard.press("Enter");
  expect(await at()).toBe("Moment in the film");
  const moment = page.getByLabel("Moment in the film");
  expect(await moment.getAttribute("aria-valuetext")).toMatch(/seconds in\.$/);
  const shown = await moment.inputValue();
  await page.keyboard.press("ArrowLeft");
  expect(Number(await moment.inputValue())).toBe(Number(shown) - 1);

  await tabTo("I already gave them something");
  await page.keyboard.press("Enter");
  expect(await at()).toBe("Did you already give them something?");
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => document.activeElement?.closest(".given") !== null)).toBe(true);
}, 90_000);

/** Buttons, links and fields that are cut off, or that something else is lying on. */
const outOfReach = (page: Page) =>
  page.evaluate(async () => {
    const lost: string[] = [];
    const all = document.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea");
    for (const one of all) {
      if (!one.checkVisibility() || getComputedStyle(one).opacity === "0") continue;
      // Going there with the keyboard has to be enough. On the first page it also rides along.
      one.focus();
      // The browser shows a long text line by line, as somebody moves through it.
      if (one.matches("textarea")) one.scrollIntoView({ block: "nearest" });
      await new Promise((resolve) => setTimeout(resolve, 50));
      const { left, right, top, bottom } = one.getBoundingClientRect();
      const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
      if (left < 0 || right > innerWidth + 1 || !hit || !(one.contains(hit) || hit.contains(one)))
        lost.push(one.getAttribute("aria-label") ?? one.textContent);
    }
    return lost;
  });

test.each([
  { how: "zoomed to 200%", viewport: { width: 640, height: 400 }, letters: 16 },
  { how: "zoomed to 400%", viewport: { width: 320, height: 256 }, letters: 16 },
  { how: "letters twice as big", viewport: { width: 1280, height: 800 }, letters: 32 },
  { how: "letters twice as big on a phone", viewport: { width: 390, height: 844 }, letters: 32 },
])(
  "nothing gets lost with $how",
  async ({ viewport, letters }) => {
    // Only the browser’s own setting changes the size that media queries go by.
    const browser = await chromium.launch({
      channel: process.env["PUPPET_BROWSER"] ?? "chromium",
      chromiumSandbox: process.env["CI"] === undefined,
      args: [`--blink-settings=defaultFontSize=${letters}`],
    });
    try {
      const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
      const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      const lost: Record<string, string[]> = {};
      const look = async (name: string): Promise<void> => {
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(200);
        const all = await outOfReach(page);
        if ((await wide()) > 0) all.push(`${await wide()} pixels too wide`);
        if (all.length > 0) lost[name] = all;
      };
      await page.goto(site.address);
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe(
        `${letters}px`,
      );
      await look("home");
      await sendTo(page, "parcel-fee");
      await verdict(page);
      await look("verdict");
      await page.goto(page.url() + "/report");
      await page.getByLabel("Your report").waitFor();
      await look("report");
      for (const path of ["visits", "phone", "settings", "privacy"]) {
        await page.goto(site.address + path);
        await look(path);
      }
      expect(lost).toEqual({});
    } finally {
      await browser.close();
    }
  },
  90_000,
);

test("settings change the page right away, are remembered, and can be put back", async () => {
  const { page, problems } = await site.open({ viewport: { width: 1280, height: 800 } });
  await page.getByRole("link", { name: "Settings" }).click();
  const page_ = () =>
    page.evaluate(() => {
      const { dataset, style } = document.documentElement;
      return [dataset["motion"], style.colorScheme];
    });
  expect(await page_()).toEqual(["full", "light"]);
  await page.getByLabel("Night show").check();
  await page.getByLabel("Keep it still").check();
  await page.getByLabel("Silent").check();
  await page.getByLabel("Country").selectOption({ label: "Nigeria" });
  expect(await page_()).toEqual(["less", "dark"]);
  await page.reload();
  expect(await page_()).toEqual(["less", "dark"]);
  expect(await page.getByLabel("Silent").isChecked()).toBe(true);
  expect(await page.getByLabel("Country").inputValue()).toBe("NG");
  await page.getByRole("button", { name: "Put everything back" }).click();
  await page.getByText("Everything is back to how it was.").waitFor();
  expect(await page_()).toEqual(["full", "light"]);
  expect(await page.getByLabel("Country").inputValue()).toBe("other");
  expect(problems).toEqual([]);
}, 40_000);
