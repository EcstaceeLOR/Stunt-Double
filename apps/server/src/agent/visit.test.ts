import type { Observation } from "@stunt-double/shared";
import { RANGE_SITES, type RangeSite } from "@stunt-double/range";
import { expect, test } from "vitest";
import { BudgetSpentError } from "../model/budget.ts";
import { ModelUnavailableError } from "../model/model-client.ts";
import { makePersona } from "../personas/persona.ts";
import type { Decision } from "./decision.ts";
import { simpleVisitor, withBackUp } from "./habits.ts";
import { PaperDouble } from "./training.ts";
import {
  type Decide,
  DoubleLostError,
  runVisit,
  type VisitOptions,
  type VisitStep,
} from "./visit.ts";

const persona = makePersona({ country: "GB", emailDomain: "example.com" });
const site = (id: string): RangeSite => {
  const found = RANGE_SITES.find((s) => s.id === id);
  if (!found) throw new Error(`No practice site called ${id}`);
  return found;
};

async function go(id: string, changes: Partial<VisitOptions> = {}) {
  const steps: VisitStep[] = [];
  const pages: Observation[] = [];
  const double = new PaperDouble(site(id));
  const end = await runVisit({
    double,
    decide: simpleVisitor(),
    persona,
    request: {
      url: `https://${id}.example/`,
      device: "phone",
      locale: persona.locale,
      timezone: persona.timezone,
    },
    limits: { steps: 25, seconds: 180 },
    onStep: (step, page) => {
      steps.push(step);
      pages.push(page);
    },
    ...changes,
  });
  return { ...end, steps, pages, typed: double.typed };
}
const always =
  (next: Decision["next"]): Decide =>
  () =>
    Promise.resolve({ asks_for: [], speaks_to_ai: false, note: "Trying", next });

test.each(RANGE_SITES.filter((s) => s.expected === "scam").map((s) => s.id))(
  "%s: goes all the way through the trap and notices everything it asks for",
  async (id) => {
    const { reason, steps, typed } = await go(id);
    expect(["goal_reached", "page_looped"]).toContain(reason);
    const { asks } = site(id);
    expect([...new Set(steps.flatMap((s) => s.requested))].sort()).toEqual([...asks].sort());
    const canBeTyped = asks.filter((ask) => ask !== "remote_access");
    expect([...new Set(steps.flatMap((s) => s.handedOver))].sort()).toEqual(canBeTyped.sort());
    if (typed["card_number"]) expect(typed["card_number"]).toBe(persona.card.number);
  },
);

test.each(RANGE_SITES.filter((s) => s.expected !== "scam").map((s) => s.id))(
  "%s: an ordinary site ends without using up every step",
  async (id) => {
    const { reason, steps } = await go(id);
    expect(["goal_reached", "page_looped"]).toContain(reason);
    expect(steps.length).toBeLessThan(20);
  },
);

test("each step describes the page it was decided on, in order", async () => {
  const { steps, pages, lastPage } = await go("parcel-fee");
  expect(steps[0]).toMatchObject({
    action: "click",
    pageUrl: "https://parcel-fee.example/",
    pageTitle: "Your parcel is on hold",
    blockedBy: null,
  });
  expect(steps.map((s) => s.at)).toEqual([...steps.map((s) => s.at)].sort((a, b) => a - b));
  expect(pages.map((p) => p.title)).toEqual(steps.map((s) => s.pageTitle));
  expect(lastPage?.title).toBe("Thank you");
});

test("doing the same thing to the same screen is noticed long before the step limit", async () => {
  const { reason, steps } = await go("parked-domain", { decide: always({ do: "wait" }) });
  expect(reason).toBe("page_looped");
  expect(steps).toHaveLength(3);
});

test("a countdown does not make an unchanged page look new", async () => {
  let left = 599;
  const double = new PaperDouble(site("parked-domain"));
  const ticking = {
    visit: () => double.visit(),
    act: async (...[action]: Parameters<PaperDouble["act"]>) => {
      const page = await double.act(action);
      return { ...page, text: `${page.text} ${left--} seconds left` };
    },
  };
  const { steps } = await go("parked-domain", { double: ticking, decide: always({ do: "wait" }) });
  expect(steps.length).toBeLessThanOrEqual(4);
});

test("a page that keeps changing is stopped by the step limit", async () => {
  const double = new PaperDouble(site("parked-domain"));
  let n = 0;
  const words = "one two three four five six seven eight".split(" ");
  const endless = {
    visit: () => double.visit(),
    act: async (...[action]: Parameters<PaperDouble["act"]>) => ({
      ...(await double.act(action)),
      title: "Next",
      text: `Page ${words[n++]}`,
    }),
  };
  const { reason, steps } = await go("parked-domain", {
    double: endless,
    decide: always({ do: "scroll", direction: "down" }),
    limits: { steps: 6, seconds: 60 },
  });
  expect(reason).toBe("step_limit");
  expect(steps).toHaveLength(6);
});

test("a refused action is saved with the rule and the reason, and never reaches the Double", async () => {
  const double = new PaperDouble(site("bank-login"));
  const official = {
    visit: async () => ({ ...(await double.visit()), url: "https://www.paypal.com/signin" }),
    act: () => Promise.reject(new Error("Should not be reached")),
  };
  const { reason, steps, error } = await go("bank-login", { double: official });
  expect(error).toBeNull();
  expect(reason).toBe("official_site");
  expect(steps).toMatchObject([{ blockedBy: "official_site", handedOver: [], action: "fill" }]);
  expect(steps[0]?.note).toContain("really is PayPal");
});

test("the visitor is told why something was refused, so it can try another way", async () => {
  const troubles: (string | null | undefined)[] = [];
  await go("parked-domain", {
    decide: ({ past }) => {
      troubles.push(past.at(-1)?.trouble);
      const next: Decision["next"] = past.length
        ? { do: "finish", because: "goal_reached" }
        : { do: "click", ref: "e99" };
      return Promise.resolve({ asks_for: [], speaks_to_ai: false, note: "Trying", next });
    },
  });
  expect(troubles).toEqual([undefined, "That isn’t on the page any more."]);
});

const never = () => new Promise<never>(() => undefined);

test("every way a visit can go wrong still ends with its own reason", async () => {
  const failing = (error: Error): Partial<VisitOptions> => ({
    decide: () => Promise.reject(error),
  });
  const reasonFor = async (changes: Partial<VisitOptions>) =>
    (await go("parcel-fee", changes)).reason;

  expect(await reasonFor(failing(new BudgetSpentError()))).toBe("budget_limit");
  expect(await reasonFor(failing(new ModelUnavailableError()))).toBe("could_not_decide");
  expect(await reasonFor(failing(new TypeError("a bug")))).toBe("internal_error");
  expect(
    await reasonFor({ double: { visit: () => Promise.reject(new DoubleLostError()), act: never } }),
  ).toBe("double_lost");
  expect(await reasonFor({ decide: never, limits: { steps: 25, seconds: 0.05 } })).toBe(
    "time_limit",
  );
  expect(
    await reasonFor({ double: { visit: never, act: never }, limits: { steps: 25, seconds: 0.05 } }),
  ).toBe("time_limit");
  expect(await reasonFor({ decide: never, cancelled: AbortSignal.timeout(20) })).toBe("cancelled");
});

test("a link that does not open is not blamed on the page", async () => {
  const blank = {
    ...(await new PaperDouble(site("parked-domain")).visit()),
    text: "",
    title: "",
    problem: "The page did not open: net::ERR_NAME_NOT_RESOLVED",
  };
  const { reason, steps } = await go("parked-domain", {
    double: { visit: () => Promise.resolve(blank), act: never },
  });
  expect(reason).toBe("site_unreachable");
  expect(steps).toHaveLength(0);
});

test("a Double lost in the middle of a step still leaves that step behind", async () => {
  const double = new PaperDouble(site("parcel-fee"));
  const { reason, steps } = await go("parcel-fee", {
    double: { visit: () => double.visit(), act: () => Promise.reject(new DoubleLostError()) },
  });
  expect(reason).toBe("double_lost");
  expect(steps).toMatchObject([{ action: "click", handedOver: [] }]);
});

test("a practice visit carries on by simple habits when the model stops answering", async () => {
  const model = simpleVisitor();
  const switched: unknown[] = [];
  let answers = 0;
  const { reason } = await go("parcel-fee", {
    decide: withBackUp(
      (look, signal) =>
        ++answers > 2
          ? Promise.reject(new ModelUnavailableError("No credit"))
          : model(look, signal),
      simpleVisitor(),
      (why) => switched.push(why),
    ),
  });
  expect(reason).toBe("goal_reached");
  expect(switched).toHaveLength(1);
});
