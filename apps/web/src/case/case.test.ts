import { afterAll, beforeAll, expect, test } from "vitest";
import { openSite, type Site } from "../testing.ts";

let site: Site;
beforeAll(async () => {
  site = await openSite();
}, 60_000);
afterAll(() => site.close(), 30_000);

const desk = { viewport: { width: 1280, height: 800 } };

test("a pasted message becomes a visit, a verdict and a film", async () => {
  const { page, problems } = await site.open(desk);
  const box = page.getByLabel("Message or link");
  await box.fill("Swiftwing: your parcel is held. Pay £1.99 at https://parcel-fee.example.com/");
  await box.press("Enter");

  // Leaving and coming back in the middle changes nothing.
  await page.getByText("Handed over so far").waitFor({ timeout: 40_000 });
  expect(page.url()).toMatch(/\/case\/case_[\w-]{22}$/);
  await page.reload();
  await page.getByText("Handed over so far").waitFor();
  await page.getByRole("heading", { name: "This is a scam." }).waitFor({ timeout: 60_000 });

  // It rests on the moment it would have cost you, and each claim leads to its own moment.
  await page.getByText("This is where it would have cost you.").waitFor();
  const film = page.getByLabel("Moment in the film");
  const turn = await film.inputValue();
  await page.getByRole("button", { name: "Show me" }).first().click();
  await expect.poll(() => film.inputValue()).not.toBe(turn);

  // Playing starts at the beginning, once something has been picked it goes on from there.
  await film.fill("0");
  await page.getByRole("button", { name: "Play the film" }).click();
  await expect.poll(() => film.inputValue(), { timeout: 5000 }).toBe("1");
  await page.getByRole("button", { name: "Pause" }).click();

  // The address is there to read, never to click.
  await page.getByText("parcel-fee.example.com", { exact: true }).waitFor();
  const links = await page
    .locator("a")
    .evaluateAll((all) => all.map((a) => a.getAttribute("href")));
  expect(links).toEqual(["/"]);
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
