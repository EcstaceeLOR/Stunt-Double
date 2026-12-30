import { Country, RequestedItem } from "@stunt-double/shared";
import { expect, test } from "vitest";
import { HELP } from "./contacts.ts";
import { ADVICE, GIVEN, tipFor, wantedBy } from "./steps.ts";

/** Sites that belong to a government, a police force or the national fraud service itself. */
const OFFICIAL =
  /(^|\.)(gov|gov\.(uk|au|ng|in)|police\.uk|canada\.ca|antifraudcentre-centreantifraude\.ca|garda\.ie|fraudsmart\.ie|gouv\.fr|polizei\.de|sperr-notruf\.de|incibe\.es|commissariatodips\.it|poliziadistato\.it|fraudehelpdesk\.nl)$/;

test.each(Country.options)("every contact for %s comes from an official source", (country) => {
  const { bank, report } = HELP[country];
  expect(report.length).toBeGreaterThan(0);
  for (const { href, source } of [...report, ...(bank ? [bank] : [])]) {
    expect(new URL(source).hostname).toMatch(OFFICIAL);
    if (href.startsWith("tel:")) expect(href).toMatch(/^tel:\+?\d{3,15}$/);
    else expect(new URL(href).hostname).toMatch(OFFICIAL);
  }
});

test("what is most urgent comes first, however the page asked", () => {
  expect(wantedBy(["full_name", "card_number", "card_expiry", "one_time_code"])).toEqual([
    "code",
    "card",
    "contact",
  ]);
  expect(wantedBy(["remote_access", "password"])[0]).toBe("device");
});

test("there is advice for everything a page can ask for, and always a tip", () => {
  const known = RequestedItem.options.filter((item) => item !== "other");
  for (const item of known) expect(wantedBy([item]), item).toHaveLength(1);
  for (const given of GIVEN) {
    expect(ADVICE[given].text.length).toBeGreaterThan(20);
    expect(tipFor([given])).toMatch(/\.$/);
  }
  expect(tipFor([])).toContain("yourself");
});
