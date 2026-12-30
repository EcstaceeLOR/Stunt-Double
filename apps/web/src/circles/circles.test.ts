import { afterAll, beforeAll, expect, test } from "vitest";
import { objections, openSite, type Site } from "../testing.ts";

let site: Site;
/** Whoever goes to the sign-in page next. */
let next = "ada";
beforeAll(async () => {
  site = await openSite({
    signIn: {
      start: ({ state }) => `${site.address}signed-in?code=${next}&state=${state}`,
      finish: (who) => Promise.resolve({ id: who, email: `${who}@example.com`, session: null }),
      leave: () => site.address,
    },
  });
}, 60_000);
afterAll(() => site.close(), 30_000);

test("somebody asks their circle about a visit, and gets an answer", async () => {
  const [ada, ben] = [await site.open(), await site.open()];
  const { page } = ada;
  // So that nothing is judged halfway through a jump.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(site.address + "circles");
  await page.getByRole("link", { name: "Sign in to start one" }).click();
  await page.getByLabel("What it’s called").fill("Family");
  await page.getByLabel("What they call you").fill("Ada");
  await page.getByRole("button", { name: "Start the circle" }).click();
  await page.getByRole("button", { name: "Invite somebody" }).click();
  const link = await page.getByLabel("Invitation link").inputValue();
  // Nobody is shown anything unless she says so.
  expect(await page.getByLabel(/When my Double finds a scam/).isChecked()).toBe(false);

  next = "ben";
  await ben.page.goto(link);
  await ben.page.getByRole("link", { name: "Sign in" }).click();
  await ben.page.getByRole("heading", { name: "Join Family" }).waitFor();
  await ben.page.getByLabel("What they call you").fill("Ben");
  await ben.page.getByRole("button", { name: "Join" }).click();
  await ben.page.getByText("Nobody has shown anything yet").waitFor();

  await page.goto(site.address);
  await page.getByLabel("Message or link").fill("https://small-shop.example.com/");
  await page.keyboard.press("Enter");
  await page.getByRole("link", { name: "Ask your circle" }).click({ timeout: 60_000 });
  const asked = new URL(page.url()).pathname.slice(1);
  await page.getByRole("button", { name: "Show them" }).click();
  await page.getByText("Nobody has said anything yet").waitFor();

  await ben.page.reload();
  await ben.page.getByRole("link", { name: /Ada would like your opinion/ }).click();
  await ben.page.getByRole("heading", { name: "What do you tell Ada?" }).waitFor();
  await ben.page.getByLabel("Say something").fill("I buy there too.");
  await ben.page.getByRole("button", { name: "Send it to the circle" }).click();
  await ben.page.getByText("I buy there too.").waitFor();

  await page.reload();
  await page.getByText("I buy there too.").waitFor();
  expect([...ada.problems, ...ben.problems]).toEqual([]);

  // Everything large and nothing to look for, and still nothing for the checks to object to.
  const found: string[] = [];
  for (const view of ["Everything", "Big and simple"]) {
    await page.goto(site.address + "settings");
    await page.getByLabel(view).check();
    for (const path of ["", "circles", new URL(link).pathname.slice(1), asked]) {
      await page.goto(site.address + path);
      await page.waitForTimeout(700);
      found.push(...(await objections(page)));
    }
  }
  expect(found).toEqual([]);
}, 100_000);
