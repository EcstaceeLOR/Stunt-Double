import type { Page } from "playwright-core";
import { afterAll, beforeAll, expect, test } from "vitest";
import { aim } from "../show/camera.ts";
import { FLAGS } from "../show/track.ts";
import { openSite, QR_CODE, type Site } from "../testing.ts";
import { SCENES } from "./story.ts";

let site: Site;
const pictures: Uint8Array[] = [];

beforeAll(async () => {
  site = await openSite({
    readPicture: (jpeg) => {
      pictures.push(jpeg);
      return Promise.resolve("Your bank: sign in at https://bank-login.example.com/");
    },
  });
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
  await page.getByRole("button", { name: "Try one of our traps" }).focus();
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
  expect(await page.locator("main a").count()).toBe(0);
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

const SCREENS = [
  { width: 1351, height: 597 },
  { width: 1536, height: 703 },
  { width: 1280, height: 800 },
  { width: 1920, height: 950 },
  { width: 768, height: 1024 },
  { width: 390, height: 664 },
  { width: 360, height: 640 },
];

test("the words never reach the flags, in any scene on any screen", async () => {
  const { page } = await site.open({ reducedMotion: "reduce" });
  for (const viewport of SCREENS) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(150);
    const ends = await page
      .locator(".panel")
      .evaluateAll((all) =>
        all.map((panel) => panel.querySelector("p")!.getBoundingClientRect().bottom),
      );
    expect(ends).toHaveLength(SCENES.length + 1);
    for (const [scene, end] of ends.entries()) {
      const { size, bottom } = aim(viewport.width, viewport.height, scene === 0 ? 0 : 1);
      const flags = viewport.height - (bottom - FLAGS) * size;
      expect(end, `scene ${scene} at ${viewport.width}`).toBeLessThan(flags);
    }
  }
}, 40_000);

test.each([...SCREENS, { width: 1200, height: 520 }])(
  "picking a trap moves nothing at $width by $height, and the way on stays in sight",
  async (viewport) => {
    const { page, problems } = await site.open({ viewport });
    await page.evaluate(() => document.fonts.ready);
    // Until the headline has ridden in.
    await page.waitForTimeout(1500);
    const send = page.getByRole("button", { name: "Send the Double" });
    const places = async () => [
      await page.locator("canvas").boundingBox(),
      await page.getByRole("heading", { level: 1 }).boundingBox(),
      await send.boundingBox(),
      await page.evaluate(() => scrollY),
    ];
    const before = await places();
    const traps = page.getByRole("button", { name: "Try one of our traps" });
    await traps.click();
    const choice = page.getByRole("group", { name: "Our own traps" });
    const { y, height } = (await choice.boundingBox())!;
    expect(y + height).toBeLessThanOrEqual(viewport.height);
    expect(await places()).toEqual(before);

    await page.keyboard.press("Tab");
    await page.keyboard.press("Escape");
    expect(await choice.count()).toBe(0);
    expect(await traps.evaluate((button) => button === document.activeElement)).toBe(true);

    await traps.click();
    await choice.getByRole("button", { name: "A bank warning" }).click();
    expect(await choice.count()).toBe(0);
    const [canvas, title, , scrolled] = await places();
    expect([canvas, title, scrolled]).toEqual([before[0], before[1], before[3]]);
    await expect
      .poll(async () => {
        const box = (await send.boundingBox())!;
        return box.y > 0 && box.y + box.height < viewport.height;
      })
      .toBe(true);
    expect(await page.getByLabel("Message or link").inputValue()).toContain("bank-login");
    expect(await send.evaluate((button) => button === document.activeElement)).toBe(true);
    expect(problems).toEqual([]);
  },
  40_000,
);

test("the name and the switch stay put on every page, and the name leads home", async () => {
  const { page, problems } = await site.open({ viewport: { width: 1351, height: 597 } });
  const name = page.getByRole("link", { name: "Stunt Double" });
  const inPlace = async (): Promise<void> => {
    const { y, height } = (await name.boundingBox())!;
    expect(y).toBeGreaterThan(0);
    expect(y + height).toBeLessThan(80);
  };
  const down = () => page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));

  await page.getByRole("button", { name: "Try one of our traps" }).click();
  await down();
  await inPlace();
  await page.getByRole("button", { name: "Night show" }).click();
  await name.click();
  await expect.poll(() => page.evaluate(() => scrollY), { timeout: 5000 }).toBe(0);
  expect(await page.getByRole("group", { name: "Our own traps" }).count()).toBe(0);

  for (const path of ["settings", "privacy", "phone", "visits"]) {
    await page.goto(site.address + path);
    await down();
    await inPlace();
    await page.getByRole("button", { name: "Day show" }).waitFor();
    await name.click();
    await page.getByLabel("Message or link").waitFor();
    expect(page.url()).toBe(site.address);
  }
  expect(problems).toEqual([]);
}, 40_000);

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

test("a QR code is read on the spot, and a screenshot is sent off to be read", async () => {
  const { page, problems } = await site.open({ viewport: { width: 390, height: 844 } });
  const box = page.getByLabel("Message or link");
  const picker = page.getByLabel("Use a screenshot or a photo of a QR code");
  const png = (buffer: Buffer) => ({ name: "picture.png", mimeType: "image/png", buffer });

  await picker.setInputFiles(png(Buffer.from(QR_CODE, "base64")));
  await page.getByText("This is what the picture says.").waitFor();
  expect(await box.inputValue()).toBe("https://parcel-fee.example.com/");
  expect(pictures).toHaveLength(0);

  await picker.setInputFiles(png(await page.screenshot()));
  await expect
    .poll(() => box.inputValue(), { timeout: 15_000 })
    .toContain("https://bank-login.example.com/");
  expect(Buffer.from(pictures[0]!.subarray(0, 2)).toString("hex")).toBe("ffd8");

  await picker.setInputFiles(png(Buffer.from("not a picture")));
  await page.getByText("We can’t open that.").waitFor();
  expect(problems).toEqual([]);
}, 40_000);
