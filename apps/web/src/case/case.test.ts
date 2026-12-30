import { afterAll, beforeAll, expect, test } from "vitest";
import { collisions, openSite, type Site } from "../testing.ts";

let site: Site;
/** About a quarter of a second of nothing. Every frame starts with the same four bytes. */
const SILENCE = new Uint8Array(417 * 10).map((_, n) => [0xff, 0xfb, 0x90, 0][n % 417] ?? 0);
const spoken: string[] = [];
beforeAll(async () => {
  site = await openSite({
    speak: (line) => {
      spoken.push(line);
      return Promise.resolve(SILENCE);
    },
  });
}, 60_000);
afterAll(() => site.close(), 30_000);

const desk = { viewport: { width: 1280, height: 800 } };

test("a pasted message becomes a visit, a verdict and a film", async () => {
  const { page, problems } = await site.open(desk);
  const box = page.getByLabel("Message or link");
  await page.getByRole("button", { name: "Try one of our traps" }).click();
  await page.getByRole("button", { name: "A parcel fee" }).click();
  expect(await box.inputValue()).toMatch(/^Swiftwing: .* https:\/\/parcel-fee\.example\.com\/$/);
  await box.press("Enter");

  // Leaving and coming back in the middle changes nothing.
  await page.getByText("Handed over so far").waitFor({ timeout: 40_000 });
  expect(page.url()).toMatch(/\/case\/case_[\w-]{22}$/);
  await page.reload();
  await page.getByText("Handed over so far").waitFor();
  await page.getByRole("heading", { name: "This is a scam." }).waitFor({ timeout: 60_000 });

  // It rests on the moment it would have cost you, and each claim leads to its own moment.
  await page.locator(".moment", { hasText: "This is where it would have cost you." }).waitFor();
  const film = page.getByLabel("Moment in the film");
  const turn = await film.inputValue();
  await page.getByRole("button", { name: "Show me" }).first().click();
  await expect.poll(() => film.inputValue()).not.toBe(turn);

  // Playing starts at the beginning, once something has been picked it goes on from there.
  await film.fill("0");
  const clip = page.waitForResponse((r) => r.headers()["content-type"] === "audio/mpeg");
  await page.getByRole("button", { name: "Play the film" }).click();
  expect((await clip).ok()).toBe(true);
  const moment = async (): Promise<number> => Number(await film.inputValue());
  await expect.poll(moment, { timeout: 5000 }).toBeGreaterThan(0);
  // Without sound it goes on too, at the pace of reading.
  await page.getByRole("button", { name: "Sound" }).click();
  const muted = await moment();
  await expect.poll(moment, { timeout: 8000 }).toBeGreaterThan(muted);
  await page.getByRole("button", { name: "Pause" }).click();

  // What is written is what was said, and nothing was said twice.
  await page.getByText("Read the film instead").click();
  expect(await page.locator(".script li").allTextContents()).toEqual(spoken);
  await page.locator(".script li button").last().click();
  await expect.poll(() => film.inputValue()).toBe(String(spoken.length - 1));

  // The address is there to read, never to click.
  await page.getByText("parcel-fee.example.com, one of our own traps").waitFor();
  const links = await page
    .locator("a")
    .evaluateAll((all) => all.map((a) => a.getAttribute("href") ?? ""));
  expect(links.filter((link) => link.includes("example"))).toEqual([]);

  // Someone who already fell for it gets the most urgent thing first, for where they live.
  await page.getByRole("button", { name: "I already gave them something" }).click();
  await page.getByRole("button", { name: "My card details" }).click();
  await page.getByRole("button", { name: "A code from my bank or phone" }).click();
  const todo = page.locator(".todo h3");
  expect(await todo.allTextContents()).toEqual([
    "Tell your bank you gave away a code.",
    "Freeze the card.",
    "Stop talking to them.",
    "Report it.",
  ]);
  await page.getByRole("link", { name: "Call 159" }).waitFor();
  await page.getByLabel("Where do you live?").selectOption({ label: "Nigeria" });
  await page.getByRole("link", { name: "Call +234 916 834 3711" }).waitFor();

  // Others can be warned. They get the film, without a way to get there, until it is switched off.
  await page.getByRole("link", { name: "Warn others" }).click();
  await page.getByText("This is what others will see.").waitFor();
  await page.getByRole("button", { name: "Make a link" }).click();
  const link = await page.getByLabel("Link to share").inputValue();
  const stranger = await site.open();
  await stranger.page.goto(link);
  await stranger.page.getByRole("heading", { name: "This is a scam." }).waitFor();
  const reused = stranger.page.waitForResponse((r) => r.headers()["content-type"] === "audio/mpeg");
  await stranger.page.getByRole("button", { name: "Play the film" }).click();
  expect((await reused).ok()).toBe(true);
  expect(new Set(spoken).size).toBe(spoken.length);
  expect(await stranger.page.getByRole("button", { name: "Delete this visit" }).count()).toBe(0);
  await page.getByRole("button", { name: "Switch it off" }).click();
  await page.getByText("It stopped working for everyone.").waitFor();
  await stranger.page.reload();
  await stranger.page.getByText("This link doesn’t work any more.").waitFor();
  await page.goBack();

  // It hangs on the wall of past visits until it is deleted.
  await page.getByRole("link", { name: "Your visits" }).click();
  await page.getByRole("link", { name: "This is a scam" }).click();
  await page.getByRole("button", { name: "Delete this visit" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByText("You haven’t sent a Double anywhere yet.").waitFor();
  await page.getByRole("link", { name: "Privacy" }).click();
  await page.getByRole("heading", { name: "Who else gets something" }).waitFor();
  await page.reload();
  await page.getByText("deleted after 30 days").waitFor();
  expect(problems).toEqual([]);
}, 120_000);

test("a visit can be called off, and a wrong address says so", async () => {
  const { page } = await site.open({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  await page.getByLabel("Message or link").fill("https://library-login.example.com/");
  await page.getByRole("button", { name: "Send the Double" }).click();
  await page.getByRole("button", { name: "Call it off" }).click();
  await page.getByRole("heading", { name: "You called it off." }).waitFor({ timeout: 30_000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await page.goto(`${site.address}case/case_${"0".repeat(22)}`);
  await page.getByRole("heading", { name: "There’s no visit here." }).waitFor();
}, 60_000);

test("a verdict fits every screen, with nothing on top of anything else", async () => {
  const { page, problems } = await site.open({
    viewport: { width: 360, height: 640 },
    hasTouch: true,
    isMobile: true,
  });
  const parts =
    ".top > *, .say h1, .say p, .actions > *, .loot h2, .loot li, .phone, .stages, .strip > button, .player > button, .moment, .track input";
  await page.getByLabel("Message or link").fill("https://parcel-fee.example.com/");
  await page.getByRole("button", { name: "Send the Double" }).click();
  await page.getByText("Handed over so far").waitFor({ timeout: 40_000 });
  expect(await collisions(page, parts)).toEqual([]);
  await page.getByRole("heading", { name: "This is a scam." }).waitFor({ timeout: 60_000 });
  await page.emulateMedia({ reducedMotion: "reduce" });

  for (const [width, height] of [
    [320, 568],
    [360, 640],
    [390, 664],
    [412, 780],
    [600, 900],
    [768, 1024],
    [844, 390],
    [1024, 768],
    [1351, 597],
    [1920, 950],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(150);
    const size = `${width} by ${height}`;
    expect(await collisions(page, parts), size).toEqual([]);
    expect(await page.locator(".loot li:not(.later)").count()).toBe(6);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    const play = page.getByRole("button", { name: "Play the film" });
    const { y, height: high } = (await play.boundingBox())!;
    // On a computer all of it is seen at once.
    if (width > 1000) expect(y + high, size).toBeLessThan(height);
  }

  // On a phone the film and its controls are.
  await page.setViewportSize({ width: 360, height: 640 });
  await page.getByRole("button", { name: "Play the film" }).click();
  const top = async (): Promise<number> => (await page.locator(".phone").boundingBox())!.y;
  await expect.poll(top).toBeGreaterThan(60);
  const pause = (await page.getByRole("button", { name: "Pause" }).boundingBox())!;
  expect(pause.y + pause.height).toBeLessThan(640);
  expect(problems).toEqual([]);
}, 120_000);

test("an evidence file is made when somebody asks, and can be taken back", async () => {
  const { page, problems } = await site.open({ viewport: { width: 360, height: 640 } });
  await page.getByLabel("Message or link").fill("https://parcel-fee.example.com/");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Make the evidence file" }).click({ timeout: 60_000 });
  const link = page.getByLabel("Link to the evidence file");
  await expect.poll(() => link.inputValue()).toMatch(/\/proof\/[\w-]{22}$/);
  await page.getByText("every page says that it’s only practice").waitFor();
  expect(await collisions(page, ".proof > *, .reasons h2")).toEqual([]);
  // Whoever has the link can open it, without having been here before.
  const made = await link.inputValue();
  const pdf = await fetch(made);
  expect(pdf.headers.get("content-type")).toBe("application/pdf");
  expect(pdf.headers.get("x-robots-tag")).toContain("noindex");
  expect((await pdf.text()).slice(0, 5)).toBe("%PDF-");
  expect((await fetch(`${made}/film`)).headers.get("content-type")).toBe("video/webm");
  // It is still there for somebody who comes back.
  await page.reload();
  expect(await link.inputValue()).toBe(made);
  await page.getByRole("button", { name: "Take it back" }).click();
  await page.getByText("The link is off, and nobody can open the file any more.").waitFor();
  expect(await link.count()).toBe(0);
  expect((await fetch(made)).status).toBe(404);
  expect(problems).toEqual([]);
}, 90_000);

test("a page that hides from the first Double is caught by the second", async () => {
  const { page } = await site.open();
  await page.getByLabel("Message or link").fill("https://picks-its-visitors.example.com/");
  await page.getByRole("button", { name: "Send the Double" }).click();
  await page.getByRole("heading", { name: "It may be hiding." }).waitFor({ timeout: 40_000 });
  await page.getByRole("heading", { name: "This is a scam." }).waitFor({ timeout: 60_000 });
  await page.getByText("It showed one Double next to nothing").waitFor();
  await page.getByText("Two Doubles went in").waitFor();
}, 120_000);

test("the owner sees how visits are going and can pause them, and nobody else can", async () => {
  const { page } = await site.open(desk);
  await page.goto(`${site.address}owner`);
  await page.getByLabel("Owner’s key").fill("a guess");
  await page.getByRole("button", { name: "Open" }).click();
  await page.getByText("That isn’t the key.").waitFor();

  await page.goto(site.address);
  await page.goto(site.ownerLink);
  await page.getByRole("heading", { name: "All quiet backstage." }).waitFor();
  expect(page.url()).toBe(`${site.address}owner`);
  expect(await page.locator("main").innerText()).not.toMatch(/example\.com|Swiftwing/);
  await page.getByRole("button", { name: "Pause all visits" }).click();
  await page.getByRole("heading", { name: "The show is paused." }).waitFor();

  const visitor = await site.open(desk);
  await visitor.page.getByLabel("Message or link").fill("https://parcel-fee.example.com/");
  await visitor.page.getByRole("button", { name: "Send the Double" }).click();
  await visitor.page.getByText("The Double is resting.").waitFor();
  await page.getByRole("button", { name: "Let visits start again" }).click();
  await page.getByRole("heading", { name: "All quiet backstage." }).waitFor();
}, 60_000);
