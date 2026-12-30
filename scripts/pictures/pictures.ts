// Takes a picture of every page, on a computer by day and on a phone by night, after real visits to
// our own traps. GitHub runs this for every pull request, so a change can be looked at.
//   npm run pictures            puts them in ./pictures
import { mkdirSync } from "node:fs";
import type { Outcome, SharedVisit } from "@stunt-double/shared";
import type { BrowserContextOptions, Page } from "playwright-core";
import { openSite } from "../../apps/web/src/testing.ts";

const folder = process.argv[2] ?? "pictures";
mkdirSync(folder, { recursive: true });

const site = await openSite();
const films = new Map<string, SharedVisit>();
const stills = new Map<string, Buffer>();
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

/** Twice as big, as people with poor sight set it. Everything still has to fit. */
async function zoomIn(): Promise<void> {
  const { page, problems } = await site.open({
    viewport: { width: 640, height: 400 },
    deviceScaleFactor: 2,
  });
  await take(page, "home", "zoomed-in");
  await page.goto(site.address + "visits");
  await take(page, "visits", "zoomed-in");
  if (problems.length > 0) throw new Error(`Zoomed in: ${problems.join("; ")}`);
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
    // The film as others get it, kept for the cards below.
    const shared = await page.request.get(page.url().replace("/case/", "/api/cases/") + "/shared");
    films.set(trap, (await shared.json()) as SharedVisit);
    const picture = await page.locator(".screen img").getAttribute("src");
    if (picture)
      stills.set(trap, await (await page.request.get(new URL(picture, page.url()).href)).body());
    if (trap === "parcel-fee") {
      const visit = page.url();
      await page.goto(visit + "/report");
      await page.locator("h1").waitFor();
      await take(page, "report", screen);
      await page.goto(visit);
      await page.getByRole("link", { name: "Warn others" }).click();
      await page.getByText("This is what others will see.").waitFor();
      await take(page, "share", screen, false);
      await page.getByRole("button", { name: "Make a link" }).click();
      await page.getByText("Anyone with this link").waitFor();
      await take(page, "shared", screen, false);
    }
  }
  for (const path of ["visits", "phone", "settings", "privacy"]) {
    await page.goto(site.address + path);
    await take(page, path, screen);
  }
  await page.goto(site.ownerLink);
  await page.getByText("in the last 24 hours").first().waitFor();
  await take(page, "owner", screen);
  if (problems.length > 0) throw new Error(`${screen}: ${problems.join("; ")}`);
}

/** The pictures chat apps show under a link, made from the real pages. Copied to apps/web/public/share. */
async function makeCards(): Promise<void> {
  const { page } = await site.open({ viewport: { width: 1200, height: 630 }, bypassCSP: true });
  const card = async (name: string, hide: string): Promise<void> => {
    await page.addStyleTag({ content: `${hide}, .switch { display: none !important }` });
    await take(page, `card-${name}`, "chat", false);
  };
  await card("home", ".others, form, .cue, .intro");
  const outcomes: [Outcome, string][] = [
    ["scam", "parcel-fee"],
    ["very_suspicious", "parcel-fee"],
    ["could_not_tell", "small-shop"],
    ["nothing_bad_this_time", "small-shop"],
  ];
  for (const [outcome, trap] of outcomes) {
    const film = films.get(trap);
    const still = stills.get(trap);
    if (!film?.verdict || !still) throw new Error(`There is no film of ${trap}`);
    const json = { ...film, verdict: { ...film.verdict, outcome } };
    await page.route("**/api/shared/**", (route) =>
      route.request().url().includes("/media/")
        ? route.fulfill({ body: still, contentType: "image/jpeg" })
        : route.fulfill({ json: route.request().url().endsWith("/voice") ? [] : json }),
    );
    await page.goto(`${site.address}s/${"0".repeat(22)}`);
    await page.locator(".screen img").waitFor();
    await card(outcome, ".strip, .address, .actions, .say p, .touch");
    await page.unroute("**/api/shared/**");
  }
}

try {
  for (const [screen, options] of Object.entries(SCREENS)) await lookAround(screen, options);
  await zoomIn();
  await makeCards();
  console.log(`The pictures are in ${folder}`);
} finally {
  await site.close();
}
