// Takes a picture of every page, on a computer by day and on a phone by night, after real visits to
// our own traps. GitHub runs this for every pull request, so a change can be looked at.
//   npm run pictures            puts them in ./pictures
import { mkdirSync } from "node:fs";
import type { BrowserContextOptions, Page } from "playwright-core";
import { openSite } from "../../apps/web/src/testing.ts";

const folder = process.argv[2] ?? "pictures";
mkdirSync(folder, { recursive: true });

const site = await openSite();
const SCREENS: Record<string, BrowserContextOptions> = {
  "computer-day": { viewport: { width: 1280, height: 800 }, colorScheme: "light" },
  "phone-night": {
    viewport: { width: 390, height: 844 },
    colorScheme: "dark",
    isMobile: true,
    hasTouch: true,
  },
};

async function take(page: Page, name: string, screen: string, fullPage = true): Promise<void> {
  // Long enough for whatever moves to have landed.
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${folder}/${name}-${screen}.jpg`, quality: 80, fullPage });
  const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (over > 0) throw new Error(`${name} is ${over} pixels too wide on ${screen}`);
}

async function lookAround(screen: string, options: BrowserContextOptions): Promise<void> {
  const { page, problems } = await site.open(options);
  await take(page, "home", screen, false);
  for (const trap of ["small-shop", "parcel-fee"]) {
    await page.goto(site.address);
    await page.getByLabel("Message or link").fill(`Look at https://${trap}.example.com/`);
    await page.getByRole("button", { name: "Send the Double" }).click();
    if (trap === "parcel-fee") {
      await page.getByText("Handed over so far").waitFor({ timeout: 60_000 });
      await take(page, "live", screen, false);
    }
    await page.getByRole("button", { name: "Check another message" }).waitFor({ timeout: 90_000 });
    await take(page, trap, screen);
  }
  for (const path of ["visits", "privacy"]) {
    await page.goto(site.address + path);
    await take(page, path, screen);
  }
  if (problems.length > 0) throw new Error(`${screen}: ${problems.join("; ")}`);
}

try {
  for (const [screen, options] of Object.entries(SCREENS)) await lookAround(screen, options);
  console.log(`The pictures are in ${folder}`);
} finally {
  await site.close();
}
