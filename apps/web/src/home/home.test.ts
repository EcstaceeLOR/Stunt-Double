import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serve, type ServerType } from "@hono/node-server";
import { createApp } from "@stunt-double/server";
import { chromium, type Browser, type BrowserContextOptions, type Page } from "playwright-core";
import { build } from "vite";
import { afterAll, beforeAll, expect, test } from "vitest";
import { SCENES } from "./story.ts";

const root = join(import.meta.dirname, "../..");
const outDir = mkdtempSync(join(tmpdir(), "stunt-double-web-"));
let server: ServerType;
let browser: Browser;
let address = "";

beforeAll(async () => {
  await build({ root, logLevel: "error", build: { outDir, emptyOutDir: true } });
  // Through the real server, so its rules about what a page may load are tested too.
  const { fetch } = createApp({ webDir: outDir });
  address = await new Promise((resolve) => {
    server = serve({ fetch, hostname: "127.0.0.1", port: 0 }, ({ port }) => {
      resolve(`http://127.0.0.1:${port}/`);
    });
  });
  browser = await chromium.launch({
    channel: process.env["PUPPET_BROWSER"] ?? "chromium",
    // GitHub’s Linux machines do not allow Chromium to build its own sandbox.
    chromiumSandbox: process.env["CI"] === undefined,
  });
}, 60_000);

afterAll(async () => {
  await browser.close();
  server.close();
  rmSync(outDir, { recursive: true, force: true });
}, 20_000);

async function open(options: BrowserContextOptions): Promise<{ page: Page; problems: string[] }> {
  const context = await browser.newContext({ colorScheme: "light", ...options });
  const page = await context.newPage();
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  await page.goto(address);
  await page.locator("h1").waitFor();
  return { page, problems };
}

const scrollToScene = (page: Page, scene: number) =>
  page.evaluate((share) => {
    const ride = document.querySelector<HTMLElement>(".ride")!;
    scrollTo(0, (ride.offsetHeight - innerHeight) * share);
  }, scene / SCENES.length);

test("scrolling rides past every scene, and the last one leads back to the box", async () => {
  const { page, problems } = await open({ viewport: { width: 1280, height: 800 } });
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
  const { page } = await open({ viewport: { width: 1280, height: 800 } });
  await page.getByRole("button", { name: "Send the Double" }).focus();
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => document.activeElement?.textContent)).toBe("Check a message");
  const heading = page.getByRole("heading", { name: SCENES.at(-1)!.title });
  await expect
    .poll(async () => Math.round((await heading.boundingBox())?.x ?? -1), { timeout: 8000 })
    .toBe(64);
}, 40_000);

test("the box asks for a message, takes one with Enter and never makes it clickable", async () => {
  const { page, problems } = await open({ viewport: { width: 1280, height: 800 } });
  const box = page.getByLabel("Message or link");
  await page.getByRole("button", { name: "Send the Double" }).click();
  await page.getByText("Paste the message or link first.").waitFor();
  expect(await box.getAttribute("aria-invalid")).toBe("true");
  await box.fill("Your parcel is held. Pay £1.99 at https://parcel-fee.example/pay");
  await box.press("Enter");
  await page.getByText("nothing was sent").waitFor();
  expect(await page.locator("a").count()).toBe(0);
  expect(problems).toEqual([]);
}, 40_000);

test.each([
  { width: 360, height: 640 },
  { width: 390, height: 844 },
])(
  "fits a $width by $height phone",
  async (viewport) => {
    const { page, problems } = await open({ viewport, hasTouch: true, isMobile: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    const send = await page.getByRole("button", { name: "Send the Double" }).boundingBox();
    expect(send!.y + send!.height).toBeLessThan(viewport.height);
    expect(problems).toEqual([]);
  },
  40_000,
);

test("stands still for people who ask for less motion", async () => {
  const { page } = await open({ viewport: { width: 800, height: 600 }, reducedMotion: "reduce" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  const picture = () => page.locator("canvas").evaluate((c: HTMLCanvasElement) => c.toDataURL());
  const before = await picture();
  await page.waitForTimeout(400);
  expect(await picture()).toBe(before);
}, 40_000);

test("follows the device for day or night, and remembers a change", async () => {
  const { page } = await open({ viewport: { width: 800, height: 600 }, colorScheme: "dark" });
  await page.getByRole("button", { name: "Day show" }).click();
  await page.reload();
  await page.getByRole("button", { name: "Night show" }).waitFor();
}, 40_000);
