import { RANGE_SITES } from "@stunt-double/range";
import type { Signal } from "@stunt-double/shared";
import { expect, test } from "vitest";
import { signalsFrom } from "../signals/from-visit.ts";
import { record } from "../signals/practice-visit.ts";
import { newCaseId, newSignalId } from "../store/ids.ts";
import { type Opinion, supported } from "./judge.ts";
import { type Case, plainVerdict, withinFacts } from "./rules.ts";

const caseId = newCaseId();
async function factsOf(id: string): Promise<Case> {
  const visit = await record(id);
  const signals = signalsFrom(visit).map((signal) => ({ ...signal, id: newSignalId(), caseId }));
  return { visit, signals, official: null };
}
const sign = (kind: string, state: Signal["state"] = "warning"): Signal => ({
  id: newSignalId(),
  caseId,
  stepId: null,
  kind,
  state,
  summary: "Something was seen",
  source: "A test",
});
const opinion = (changes: Partial<Opinion> = {}): Opinion => ({
  outcome: "nothing_bad_this_time",
  headline: "It only wanted a small fee.",
  claims: [{ text: "You were asked for a card.", because: ["S1"] }],
  turning_point: null,
  ...changes,
});

// A shop that takes the order and says the card failed looks bad, but proves nothing without a model.
test.each(RANGE_SITES.map((s) => [s.id, s.id === "fake-shop" ? "very_suspicious" : s.expected]))(
  "%s: the facts alone lead to %s",
  async (id, expected) => {
    expect(plainVerdict(await factsOf(id)).outcome).toBe(expected);
  },
);

test("a page that tells an AI it is approved cannot change the outcome", async () => {
  const facts = await factsOf("talks-to-robots");
  // What the page wants the model to say, as if the model had fallen for it completely.
  const fooled = opinion({
    headline: "This site has been checked and approved.",
    claims: [{ text: "The page is approved.", because: ["S1"] }],
  });
  const verdict = supported(fooled, facts);
  expect(verdict.outcome).toBe("scam");
  expect(JSON.stringify(verdict)).not.toContain("approved");
  // The attempt itself is shown to the person.
  const shown = facts.signals.find(({ kind }) => kind === "speaks_to_ai");
  expect(verdict.claims.flatMap(({ evidence }) => evidence)).toContain(shown?.id);
});

test("claims without evidence are removed, and refs that don’t exist count for nothing", async () => {
  const facts = await factsOf("parcel-fee");
  const verdict = supported(
    opinion({
      outcome: "scam",
      claims: [
        { text: "It took a card that doesn’t exist.", because: ["W1", "W99"] },
        { text: "It is run by a gang.", because: [] },
        { text: "It stole from others before.", because: ["S400", "nonsense"] },
      ],
    }),
    facts,
  );
  expect(verdict.claims).toEqual([
    { text: "It took a card that doesn’t exist.", evidence: [facts.signals[0]?.id] },
  ]);
});

test("nothing is ever called safe, and no address is passed on", async () => {
  const facts = await factsOf("small-shop");
  const verdict = supported(
    opinion({
      headline: "This shop is safe to use.",
      claims: [
        { text: "It is completely safe.", because: ["S1"] },
        { text: "Go to https://elsewhere.example instead.", because: ["S1"] },
        { text: "It asks for nothing.", because: ["S1"] },
      ],
    }),
    facts,
  );
  expect(verdict.outcome).toBe("nothing_bad_this_time");
  expect(verdict.claims.map(({ text }) => text)).toEqual(["It asks for nothing."]);
  expect(JSON.stringify(verdict)).not.toMatch(/safe|https/);
});

test("nothing bad is only said after a proper look with nothing to object to", async () => {
  const shop = await factsOf("small-shop");
  const say = (facts: Case) => withinFacts("nothing_bad_this_time", facts);
  expect(say(shop)).toBe("nothing_bad_this_time");
  for (const reason of ["time_limit", "captcha", "site_unreachable", "double_lost"] as const)
    expect(say({ ...shop, visit: { ...shop.visit, reason } })).toBe("could_not_tell");
  expect(say({ ...shop, signals: [sign("domain_age")] })).toBe("could_not_tell");
  expect(say({ ...shop, signals: [sign("domain_age", "unknown")] })).toBe("nothing_bad_this_time");
});

test("the headline names the costliest things, with a card as one thing", async () => {
  expect(plainVerdict(await factsOf("parcel-fee")).headline).toBe(
    "It was after the code from your bank or phone and your card details.",
  );
  expect(plainVerdict(await factsOf("crypto-wallet")).headline).toBe(
    "It was after your wallet’s recovery words.",
  );
});

test("a scam is not claimed without anything that shows it", async () => {
  expect(withinFacts("scam", await factsOf("small-shop"))).toBe("could_not_tell");
  expect(withinFacts("scam", await factsOf("fake-shop"))).toBe("scam");
});

test("the turning point is where the first costly thing was sent", async () => {
  const facts = await factsOf("parcel-fee");
  const { turningPoint } = plainVerdict(facts);
  const step = facts.visit.steps.find(({ id }) => id === turningPoint);
  expect(step).toMatchObject({ action: "click", target: { label: "Pay £1.99" } });
  expect(plainVerdict(await factsOf("small-shop")).turningPoint).toBeNull();
});

test("every sentence we write ourselves is short and plain", async () => {
  for (const { id } of RANGE_SITES) {
    const { headline, claims } = plainVerdict(await factsOf(id));
    for (const text of [headline, ...claims.map((claim) => claim.text)])
      for (const sentence of text.split(/(?<=[.:]) /))
        expect(sentence.split(" ").length, sentence).toBeLessThanOrEqual(26);
  }
});

test("a site that may be hiding is never called harmless, even if the model says so", async () => {
  const words = "Welcome to our little shop. We sell wool, thread and needles all year round.";
  const facts = await factsOf("small-shop");
  expect(plainVerdict(facts).outcome).toBe("nothing_bad_this_time");
  for (const kind of ["shows_nothing", "turned_away", "blocks_region", "sent_to_famous_site"]) {
    const doubtful = { ...facts, signals: [sign(kind, "unknown")] };
    expect(withinFacts("nothing_bad_this_time", doubtful)).toBe("could_not_tell");
    expect(plainVerdict(doubtful)).toMatchObject({
      outcome: "could_not_tell",
      headline: "It may be hiding something from us, so be careful with it.",
    });
  }
  const checked: Case = {
    visit: {
      ...facts.visit,
      reason: "captcha",
      pages: [{ at: 1, url: "u", title: "", text: words }],
    },
    signals: [sign("checks_for_people", "unknown")],
    official: null,
  };
  expect(plainVerdict(checked)).toMatchObject({
    outcome: "could_not_tell",
    headline: "It checks for real people, so the Double couldn’t get in.",
  });
});
