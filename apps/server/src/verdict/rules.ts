import type { Outcome, RequestedItem, Signal, Step, Verdict } from "@stunt-double/shared";
import { inWords, thingsIn } from "@stunt-double/shared/words";
import { mayBeHiding } from "../signals/hiding.ts";
import { SENSITIVE, type VisitRecord } from "../signals/visit-record.ts";

export type Draft = Omit<Verdict, "caseId" | "createdAt">;

export interface Case {
  visit: VisitRecord;
  signals: Signal[];
  /** The organisation the submitted address really belongs to, if it is a well-known one. */
  official: string | null;
}

/** Any one of these is reason enough to stay away. */
const STRONG = new Set([
  "imitates_brand",
  "brand_mismatch",
  "made_up_password",
  "made_up_code",
  "made_up_card",
  "wants_recovery_phrase",
  "wants_remote_access",
  "sent_elsewhere",
  "offers_program",
  "speaks_to_ai",
]);
/** Nobody honest does this, so it settles the matter alone. */
const PROOF = new Set(["wants_recovery_phrase", "made_up_code", "made_up_card"]);
/** Pretending to be someone settles it as soon as the page also asks for something private. */
const DISGUISE = new Set(["imitates_brand", "brand_mismatch"]);

const warnings = ({ signals }: Case) => signals.filter(({ state }) => state === "warning");
/** What this visit showed by itself. Looking like an earlier scam proves nothing alone. */
const ownWarnings = (facts: Case) => warnings(facts).filter(({ kind }) => kind !== "seen_before");
const asksForPrivateThings = ({ visit }: Case) =>
  visit.steps.some((step) => step.requested.some((item) => SENSITIVE.has(item)));

/** The least serious outcome the facts allow, whatever anyone or anything says. */
function atLeast(facts: Case): Outcome | null {
  const strong = warnings(facts).filter(({ kind }) => STRONG.has(kind));
  const disguised = strong.some(({ kind }) => DISGUISE.has(kind)) && asksForPrivateThings(facts);
  if (strong.some(({ kind }) => PROOF.has(kind)) || disguised || strong.length > 1) return "scam";
  return strong.length > 0 ? "very_suspicious" : null;
}

const MIN_WORDS = 15;

/** "Nothing bad happened" may only be said after a real look around, with nothing to object to. */
function sawEnough(facts: Case): boolean {
  const { visit, official } = facts;
  if (warnings(facts).length > 0 || mayBeHiding(facts.signals)) return false;
  if (visit.reason === "official_site" || (official && visit.pages.length > 0)) return true;
  if (visit.reason !== "goal_reached" && visit.reason !== "page_looped") return false;
  const words = [...new Set(visit.pages.map(({ text }) => text))].join(" ");
  return words.split(/\s+/).filter(Boolean).length >= MIN_WORDS;
}

/** Keeps an outcome within what the facts support. */
export function withinFacts(outcome: Outcome, facts: Case): Outcome {
  const floor = atLeast(facts);
  if (floor === "scam") return "scam";
  if (outcome === "scam")
    return floor || (ownWarnings(facts).length > 0 && asksForPrivateThings(facts))
      ? "scam"
      : withinFacts("very_suspicious", facts);
  if (floor) return "very_suspicious";
  if (outcome === "very_suspicious")
    return warnings(facts).length > 0 || asksForPrivateThings(facts)
      ? "very_suspicious"
      : "could_not_tell";
  return outcome === "nothing_bad_this_time" && sawEnough(facts) ? outcome : "could_not_tell";
}

const COSTLY: RequestedItem[] = [
  "card_number",
  "card_security_code",
  "one_time_code",
  "password",
  "crypto_phrase",
  "bank_account",
  "national_id",
];

/** The step where a real person would have lost money or access: when the first costly thing went. */
export function turningPoint({ steps }: VisitRecord): Step["id"] | null {
  const given = steps.findIndex((step) => step.handedOver.some((item) => COSTLY.includes(item)));
  if (given !== -1) {
    const sent = steps.slice(given + 1).find((step) => step.action === "click" && !step.blockedBy);
    return (sent ?? steps[given])?.id ?? null;
  }
  return steps.find((step) => step.requested.includes("remote_access"))?.id ?? null;
}

/** A verdict from the facts alone. */
export function plainVerdict(facts: Case): Draft {
  const { visit } = facts;
  const warned = ownWarnings(facts);
  const outcome = withinFacts(
    atLeast(facts) ??
      (warned.length > 0 && asksForPrivateThings(facts)
        ? "very_suspicious"
        : "nothing_bad_this_time"),
    facts,
  );
  const bad = outcome === "scam" || outcome === "very_suspicious";
  const taken = [...new Set(visit.steps.flatMap(({ handedOver }) => handedOver))];
  const costly = taken.filter((item) => SENSITIVE.has(item));

  const claims: Draft["claims"] = warned
    .slice(0, 5)
    .map(({ id, summary }) => ({ text: summary, evidence: [id] }));
  const things = inWords(thingsIn(taken));
  if (taken.length > 0)
    claims.push({
      text: bad ? `You would have given them ${things}.` : `The Double was asked for ${things}.`,
      evidence: visit.steps.filter((step) => step.handedOver.length > 0).map(({ id }) => id),
    });
  if (!bad)
    claims.push(
      ...facts.signals
        .filter((signal) => signal.state === "clear" || mayBeHiding([signal]))
        .slice(0, 3)
        .map(({ id, summary }) => ({ text: summary, evidence: [id] })),
    );

  return {
    outcome,
    headline: headlineFor(outcome, costly, facts),
    claims,
    turningPoint: bad ? turningPoint(visit) : null,
  };
}

/**
 * For when the model could not be asked. The facts may warn all by themselves, but they miss what a
 * reader would notice, so on a page nobody knows they are not enough to say that nothing happened.
 */
export function withoutModel(facts: Case, practice: boolean): Draft {
  const plain = plainVerdict(facts);
  if (practice || facts.official || plain.outcome !== "nothing_bad_this_time") return plain;
  return { ...plain, outcome: "could_not_tell", headline: NOT_ENOUGH };
}

const NOT_ENOUGH = "There wasn’t enough to go on. Be careful with it.";

function headlineFor(
  outcome: Outcome,
  costly: RequestedItem[],
  { visit: { reason, steps }, signals, official }: Case,
): string {
  if (outcome === "scam" || outcome === "very_suspicious") {
    const wanted = thingsIn(costly).slice(0, 2);
    if (wanted.length > 0) return `It was after ${inWords(wanted)}.`;
    if (steps.some((step) => step.requested.includes("remote_access")))
      return "It wanted control of your device.";
    return "It shows signs of a trap. Stay away from it.";
  }
  if (outcome === "nothing_bad_this_time")
    return official
      ? `The address really belongs to ${official}.`
      : "The Double looked around and nobody tried anything.";
  if (reason === "goal_reached" && mayBeHiding(signals))
    return "It may be hiding something from us, so be careful with it.";
  return WHY_NOT[reason ?? "internal_error"] ?? NOT_ENOUGH;
}

const WHY_NOT: Partial<Record<NonNullable<VisitRecord["reason"]>, string>> = {
  site_unreachable: "Nothing answered at that address. It may be gone, or hiding.",
  captcha: "It checks for real people, so the Double couldn’t get in.",
  needs_real_person: "It wants you to talk to someone, and the Double can’t do that.",
  needs_real_payment: "It leads to a real payment, so the Double stopped there.",
  time_limit: "The Double ran out of time before it saw enough.",
  step_limit: "The Double went as far as it’s allowed to and still wasn’t sure.",
  budget_limit: "The Double had to stop before it saw enough.",
  double_lost: "The visit was cut short, so we only saw part of it.",
  could_not_decide: "The visit was cut short, so we only saw part of it.",
  interrupted: "The visit was cut short, so we only saw part of it.",
};
