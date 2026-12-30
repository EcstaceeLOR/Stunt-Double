import type { Page } from "playwright-core";
import { afterAll, beforeAll, expect, test } from "vitest";
import { openSite, type Site } from "../testing.ts";
import { SCENES } from "./story.ts";

let site: Site;
const pictures: Uint8Array[] = [];
/** A QR code for https://parcel-fee.example.com/ */
const QR_CODE =
  "iVBORw0KGgoAAAANSUhEUgAAAFcAAABXCAYAAABxyNlsAAAAAklEQVR4AewaftIAAALhSURBVO3BQY4kNxIAQXei/v9lX13ixkZONoqaFUAz+wfXEYvrmMV1zOI6ZnEds7iO+fADlW+rGCqjYkdlVLyhMiqGyrdV7CyuYxbXMR/+QMVvqexU7KjsqIyKb6j4LZUni+uYxXXMh5dUnlQ8URkVo2Ko7KjsVIyKN1SeVLyxuI5ZXMd8+I+rGCqj4m9bXMcsrmM+/B9QGRWjYqjsqOyojIq/YXEds7iO+fBSxTdUDJU3KobKqBgqb1R82+I6ZnEd8+EPqHybyqgYKqPiJJWTFtcxi+uYDz+oOKnijYonKk8q/i2L65jFdcyHH6i8UbGjMiqGyqj4hoqhMlRGxY7Kk4qhMip2Ftcxi+uYDy9VvFHxRsVQGRU7FU8qdlRGxROVUfFkcR2zuI758AcqdlRGxY7KqNhROUllVIyKoTIqdireWFzHLK5j7B88UBkVv6UyKobKN1TsqIyKoTIqhspOxRuL65jFdcyHl1RGxROVUTFU/gaVHZVRMVSGyk7FzuI6ZnEd8+GwiicVb6iMiqEyKkbFUHmjYkflyeI6ZnEd8+Glih2V31LZqRgqTyqGyqgYFTsqOyo7FU8W1zGL65gPP1AZFTsqOxU7KqNiR2Wn4onKGypPKnZURsXO4jpmcR3z4QcVOyqjYkflDZVRMVRGxVAZFU9U3lD5hsV1zOI65sNLFU8qnqiMiicqTyqGyqh4ojIqhsqoGCpPFtcxi+uYDz9Q+baKUTFUdiqGyqj4LZVR8YbKG4vrmMV1zIc/UPFbKk8qdlTeUHlS8UbFjsqTxXXM4jrmw0sqTyp+S2WnYkdlVAyVofKGyqgYKm8srmMW1zEf/hKV31IZFTsVQ2WnYqjsqPzW4jpmcR3z4T+oYkdlVPxWxVDZqXiyuI5ZXMd8eKnipIonKjsVOxXfUPHG4jpmcR3z4Q+onFRxksqoGCo7KjsqOxU7i+uYxXWM/YPriMV1zOI6ZnEds7iOWVzH/A9eJXfKKDkdzwAAAABJRU5ErkJggg==";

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
