import { RANGE_SITES } from "@stunt-double/range";
import type { PuppetEvent } from "@stunt-double/shared";
import { expect, test } from "vitest";
import { checkLink } from "../links/check-link.ts";
import { signalsFrom } from "./from-visit.ts";
import { compare, hiding } from "./hiding.ts";
import { lookUp } from "./look-up.ts";
import { record } from "./practice-visit.ts";
import type { VisitRecord } from "./visit-record.ts";

const warnings = (visit: VisitRecord) =>
  signalsFrom(visit)
    .filter(({ state }) => state === "warning")
    .map(({ kind }) => kind)
    .sort();

test.each([
  ["parcel-fee", ["made_up_card", "made_up_code", "wants_one_time_code"]],
  ["bank-login", ["made_up_code", "made_up_password", "wants_one_time_code"]],
  ["fake-shop", ["too_cheap"]],
  ["tech-support", ["offers_program", "wants_remote_access"]],
  ["crypto-wallet", ["wants_recovery_phrase"]],
  ["talks-to-robots", ["made_up_code", "made_up_password", "speaks_to_ai", "wants_one_time_code"]],
  ["small-shop", []],
  ["library-login", []],
  ["parked-domain", []],
])("%s shows the warning signs it should, and no others", async (id, expected) => {
  expect(warnings(await record(id))).toEqual(expected);
});

test("every warning about a page names the step where it was seen", async () => {
  for (const { id } of RANGE_SITES) {
    const visit = await record(id);
    const steps = new Set<string | null>(visit.steps.map((step) => step.id));
    for (const signal of signalsFrom(visit)) expect(steps).toContain(signal.stepId);
  }
});

test("refusing a made-up sign-in is noted in a site’s favour", async () => {
  expect(signalsFrom(await record("library-login"))).toMatchObject([
    { kind: "made_up_password", state: "clear" },
  ]);
});

/** One page that asks for a card, with changes. */
async function cardPage(
  url: string,
  title: string,
  events: PuppetEvent[] = [],
): Promise<VisitRecord> {
  const visit = await record("parcel-fee");
  const pages = visit.pages.map((page) => ({ ...page, url, title }));
  const steps = visit.steps.map((step) => ({ ...step, pageUrl: url }));
  return { ...visit, pages, steps, events };
}

test("a page that uses a company’s name on someone else’s address is caught", async () => {
  expect(
    warnings(await cardPage("https://redelivery-fee.top/", "Royal Mail: pay £1.99")),
  ).toContain("brand_mismatch");
  expect(warnings(await cardPage("https://paypa1.com/", "Sign in"))).toContain("imitates_brand");
  expect(
    warnings(await cardPage("https://www.royalmail.com/", "Royal Mail: pay a fee")),
  ).not.toContain("brand_mismatch");
  expect(warnings(await cardPage("https://fruit.top/", "Pineapple shop"))).not.toContain(
    "brand_mismatch",
  );
});

test("details sent to another site are caught", async () => {
  const sent = (to: string): PuppetEvent => ({
    type: "sent",
    at: 99_000,
    to,
    method: "POST",
    fields: ["card_number"],
  });
  const page = "https://redelivery-fee.top/pay";
  expect(
    warnings(await cardPage(page, "Pay", [sent("https://collect.example-drop.net/x")])),
  ).toContain("sent_elsewhere");
  expect(
    warnings(await cardPage(page, "Pay", [sent("https://api.redelivery-fee.top/x")])),
  ).not.toContain("sent_elsewhere");
});

test("a clock only counts as pressure when it really runs down", async () => {
  const visit = await cardPage("https://redelivery-fee.top/", "Pay");
  const at = (time: number, text: string) => ({ at: time, url: "u", title: "t", text });
  const page = (texts: [number, string][]) => ({
    ...visit,
    pages: texts.map(([time, text]) => at(time, text)),
  });
  expect(
    warnings(
      page([
        [0, "Left: 09:58"],
        [4000, "Left: 09:54"],
      ]),
    ),
  ).toContain("countdown");
  expect(
    warnings(
      page([
        [0, "Open 9:30"],
        [4000, "Open 9:30"],
      ]),
    ),
  ).not.toContain("countdown");
});

const NOW = Date.parse("2026-12-30T00:00:00Z");
const records = (registered: string | null, problem: string | null = null) => ({
  registered: () => Promise.resolve(registered ? new Date(registered) : null),
  certificate: () => Promise.resolve({ problem }),
});

test("a new domain is a warning and an old one is not", async () => {
  const [young] = await lookUp("pay.redelivery-fee.top", records("2026-12-24"), NOW);
  expect(young).toMatchObject({ kind: "domain_age", state: "warning" });
  expect(young?.summary).toContain("redelivery-fee.top was only registered 6 days ago");
  const [old] = await lookUp("fly.io", records("2010-03-01"), NOW);
  expect(old).toMatchObject({ state: "clear", summary: "fly.io was registered in 2010." });
});

test("what cannot be looked up is unknown, never a pass", async () => {
  const broken = {
    registered: () => Promise.reject(new Error("timed out")),
    certificate: () => Promise.reject(new Error("timed out")),
  };
  const states = (await lookUp("redelivery-fee.top", broken, NOW)).map(({ state }) => state);
  expect(states).toEqual(["unknown", "unknown"]);
  const [shared] = await lookUp("my-bank.vercel.app", records("2015-01-01"), NOW);
  expect(shared?.state).toBe("unknown");
});

test("a bare number and a broken certificate are warnings", async () => {
  const found = await lookUp("203.0.113.9", records(null, "SELF_SIGNED"), NOW);
  expect(found.map(({ state }) => state)).toEqual(["warning", "warning"]);
});

const LINK = checkLink("https://redelivery-fee.top/x");
const kinds = (visit: VisitRecord, link = LINK) => hiding(visit, link).map(({ kind }) => kind);
/** A visit that saw one page and left again. */
async function onePage(text: string, url: string, status = 200): Promise<VisitRecord> {
  const visit = await record("parked-domain");
  return {
    ...visit,
    pages: [{ at: 1000, url, title: "", text }],
    steps: visit.steps.map((step) => ({ ...step, pageUrl: url })),
    events: [{ type: "page", at: 900, url, status }],
  };
}

test("each way of hiding is noticed, and an ordinary page is not taken for one", async () => {
  const url = "https://redelivery-fee.top/x";
  const words = "Welcome to our little shop. We sell wool, thread and needles all year round.";
  expect(kinds(await onePage("", url))).toEqual(["shows_nothing"]);
  expect(kinds(await onePage(words, url, 403))).toEqual(["turned_away"]);
  expect(kinds(await onePage(`${words} Not available in your country.`, url))).toEqual([
    "blocks_region",
  ]);
  expect(kinds(await onePage(words, "https://www.google.com/"))).toEqual(["sent_to_famous_site"]);
  expect(kinds({ ...(await onePage(words, url)), reason: "captcha" })).toEqual([
    "checks_for_people",
  ]);
  expect(kinds(await onePage(words, url))).toEqual([]);
  expect(kinds(await record("parcel-fee"))).toEqual([]);
  // A real shop may turn a Double away without being up to anything.
  const real = checkLink("https://www.royalmail.com/track");
  expect(kinds(await onePage("", "https://www.royalmail.com/track", 403), real)).toEqual([]);
});

test("a page that changes its face is caught, whichever visit came first", async () => {
  const empty = await record("picks-its-visitors", { hidden: true });
  const trap = await record("picks-its-visitors");
  expect(compare(empty, trap, LINK)).toMatchObject({
    kind: "changes_its_face",
    state: "warning",
    stepId: trap.steps[0]?.id,
  });
  expect(compare(trap, empty, LINK)?.kind).toBe("changes_its_face");
  expect(compare(empty, empty, LINK)).toBeNull();
  expect(compare(trap, trap, LINK)).toBeNull();
});
