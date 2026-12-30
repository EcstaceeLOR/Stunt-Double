import type { Page } from "playwright-core";
import { afterAll, beforeAll, expect, test } from "vitest";
import { openSite, type Site } from "../testing.ts";
import { SCENES } from "./story.ts";

let site: Site;
beforeAll(async () => {
  site = await openSite();
}, 60_000);
afterAll(() => site.close(), 30_000);

const scrollToScene = (page: Page, scene: number) =>
  page.evaluate((share) => {
    const ride = document.querySelector<HTMLElement>(".ride")!;
    scrollTo(0, (ride.offsetHeight - innerHeight) * share);
  }, scene / SCENES.length);

test("scrolling rides past every scene, and the last one leads back to the box", async () => {
  const { page, problems } = await site.open({ viewport: { width: 1280, height: 800 } });
  for (const [n, scene] of SCENES.entries()) {
    await scrollToScene(page, n + 1);
    const heading = page.getByRole("heading", { name: scene.title });
    await expect
      .poll(async () => Math.round((await heading.boundingBox())?.x ?? -1), { timeout: 4000 })
      .toBe(64);
  }
  await page.getByRole("button", { name: "Check a message" }).click();
  await expect.poll(() => page.evaluate(() => scrollY), { timeout: 8000 }).toBe(0);
  expect(await page.evaluate(() => document.activeElement?.id)).toBe("message");
  expect(problems).toEqual([]);
}, 40_000);

test("tabbing to a later scene rides there", async () => {
  const { page } = await site.open({ viewport: { width: 1280, height: 800 } });
  await page.getByRole("button", { name: "Send the Double" }).focus();
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => document.activeElement?.textContent)).toBe("Check a message");
  const heading = page.getByRole("heading", { name: SCENES.at(-1)!.title });
  await expect
    .poll(async () => Math.round((await heading.boundingBox())?.x ?? -1), { timeout: 8000 })
    .toBe(64);
}, 40_000);

test("the box asks for a message, takes one with Enter and never makes a link clickable", async () => {
  const { page, problems } = await site.open({ viewport: { width: 1280, height: 800 } });
  const box = page.getByLabel("Message or link");
  await page.getByRole("button", { name: "Send the Double" }).click();
  await page.getByText("Paste the message or link first.").waitFor();
  expect(await box.getAttribute("aria-invalid")).toBe("true");
  await box.fill(
    "Pay £1.99 at https://parcel-fee.example.com/pay or https://parcel-help.example.com",
  );
  await box.press("Enter");
  // Two links, so it asks. They are buttons, never links that could be followed by accident.
  await page.getByText("Which one should the Double tap?").waitFor();
  expect(await page.getByRole("button", { name: /^https:/ }).count()).toBe(2);
  expect(await page.locator("a").count()).toBe(0);
  expect(problems).toEqual([]);
}, 40_000);

test.each([
  { width: 360, height: 640 },
  { width: 390, height: 844 },
])(
  "fits a $width by $height phone",
  async (viewport) => {
    const { page, problems } = await site.open({ viewport, hasTouch: true, isMobile: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    const send = await page.getByRole("button", { name: "Send the Double" }).boundingBox();
    expect(send!.y + send!.height).toBeLessThan(viewport.height);
    expect(problems).toEqual([]);
  },
  40_000,
);

test("stands still for people who ask for less motion", async () => {
  const { page } = await site.open({
    viewport: { width: 800, height: 600 },
    reducedMotion: "reduce",
  });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  const picture = () => page.locator("canvas").evaluate((c: HTMLCanvasElement) => c.toDataURL());
  const before = await picture();
  await page.waitForTimeout(400);
  expect(await picture()).toBe(before);
}, 40_000);

test("follows the device for day or night, and remembers a change", async () => {
  const { page } = await site.open({ viewport: { width: 800, height: 600 }, colorScheme: "dark" });
  await page.getByRole("button", { name: "Day show" }).click();
  await page.reload();
  await page.getByRole("button", { name: "Night show" }).waitFor();
}, 40_000);
