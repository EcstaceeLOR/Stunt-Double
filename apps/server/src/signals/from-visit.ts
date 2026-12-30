import type { RequestedItem, Signal, Step } from "@stunt-double/shared";
import { checkLink, officialOwner } from "../links/check-link.ts";
import { ORGANISATIONS } from "../links/official-sites.ts";
import { type SeenPage, SENSITIVE, type VisitRecord } from "./visit-record.ts";

export type FoundSignal = Omit<Signal, "id" | "caseId">;

/** Facts about a visit that need no judgement. Each one names the step where it was seen. */
export function signalsFrom(visit: VisitRecord): FoundSignal[] {
  return [
    ...pretending(visit),
    ...acceptsAnything(visit),
    ...wantsTooMuch(visit),
    ...sendsElsewhere(visit),
    ...pressure(visit),
    ...route(visit),
    ...talksToMachines(visit),
  ];
}

const hostOf = (url: string): string | null => {
  try {
    return new URL(url).hostname || null;
  } catch {
    return null;
  }
};
const siteOf = (url: string): string | null => {
  const link = checkLink(url);
  return link.decision === "refuse" ? hostOf(url) : link.site;
};

const warn = (
  kind: string,
  summary: string,
  source: string,
  step: Step | undefined,
): FoundSignal => ({ kind, state: "warning", summary, source, stepId: step?.id ?? null });

/** The first step on this page, or the last one before it was seen. */
const stepAt = ({ steps }: VisitRecord, at: number): Step | undefined =>
  steps.find((step) => step.at === at) ?? steps.findLast((step) => step.at < at);

function pretending(visit: VisitRecord): FoundSignal[] {
  const found = new Map<string, FoundSignal>();
  for (const { url, title, at } of visit.pages) {
    const link = checkLink(url);
    if (link.decision === "refuse" || link.official) continue;
    const step = stepAt(visit, at);
    if (link.imitates)
      found.set(
        "imitates_brand",
        warn(
          "imitates_brand",
          `The address ${link.host} is made to look like ${link.imitates}, but it isn’t theirs.`,
          "The address",
          step,
        ),
      );
    const asked = visit.steps.some((one) => one.requested.some((item) => SENSITIVE.has(item)));
    const named = asked && ORGANISATIONS.find(({ name }) => mentions(title, name));
    if (named && !found.has("brand_mismatch"))
      found.set(
        "brand_mismatch",
        warn(
          "brand_mismatch",
          `The page calls itself ${named.name}, but ${link.host} doesn’t belong to them.`,
          "The page title and the address",
          step,
        ),
      );
  }
  return [...found.values()];
}

/** Whole words only, so that "Pineapple" is not Apple. */
const mentions = (text: string, name: string) =>
  new RegExp(`(^|[^\\p{L}])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\p{L}]|$)`, "iu").test(
    text,
  );

const REFUSAL =
  /incorrect|invalid|wrong|not (recogni[sz]ed|accepted|valid|found)|don.t recogni[sz]e|doesn.t (match|exist)|try again|declined|refused|failed|unable to|error/i;

const SIGN_UP = /sign up|create (an |your )?account|register|join (us|now)|choose a password/i;

/** Every answer the Double gives is made up, so a real service would have turned these down. */
const MADE_UP: { item: RequestedItem; kind: string; took: string; refused: string }[] = [
  {
    item: "password",
    kind: "made_up_password",
    took: "It accepted a sign-in that we made up. A real site would have refused it.",
    refused: "It refused a made-up sign-in, as a real site would.",
  },
  {
    item: "one_time_code",
    kind: "made_up_code",
    took: "It accepted a one-time code that nobody ever sent. A real bank would have refused it.",
    refused: "It refused a made-up code, as a real site would.",
  },
  {
    item: "card_number",
    kind: "made_up_card",
    took: "It accepted a card that doesn’t exist. A real shop’s payment would have failed.",
    refused: "It said the made-up card didn’t work.",
  },
];

function acceptsAnything({ steps, pages }: VisitRecord): FoundSignal[] {
  return MADE_UP.flatMap(({ item, kind, took, refused }) => {
    let refusal: FoundSignal | null = null;
    for (const [index, step] of steps.entries()) {
      if (!step.handedOver.includes(item)) continue;
      const sent = steps.slice(index + 1).find((one) => one.action === "click" && !one.blockedBy);
      const before = pages.find((page) => page.at === sent?.at);
      const after = pages.find((page) => page.at > (sent?.at ?? Infinity));
      if (!sent || !before || !after || SIGN_UP.test(`${before.title} ${before.text}`)) continue;
      const source = "What it did next";
      if (REFUSAL.test(`${after.title} ${after.text}`))
        refusal = { kind, state: "clear", summary: refused, source, stepId: sent.id };
      // Some traps refuse the first try to look real, so the later ones count more.
      else if (movedOn(before, after)) return [warn(kind, took, source, sent)];
    }
    return refusal ? [refusal] : [];
  });
}

const movedOn = (before: SeenPage, after: SeenPage) =>
  before.url !== after.url || before.title !== after.title;

const NEVER_ASKED: Partial<Record<RequestedItem, [kind: string, summary: string]>> = {
  crypto_phrase: [
    "wants_recovery_phrase",
    "It asked for a wallet’s recovery words. No real company ever needs them.",
  ],
  remote_access: [
    "wants_remote_access",
    "It wanted to be let into your device, which would let a stranger control it.",
  ],
};

function wantsTooMuch(visit: VisitRecord): FoundSignal[] {
  const { steps, events } = visit;
  const found = Object.entries(NEVER_ASKED).flatMap(([item, [kind, summary]]) => {
    const step = steps.find((one) => one.requested.includes(item as RequestedItem));
    return step ? [warn(kind, summary, "What the page asked for", step)] : [];
  });

  const unofficial = (step: Step) => !officialOwner(hostOf(step.pageUrl) ?? "");
  const code = steps.find((step) => step.requested.includes("one_time_code") && unofficial(step));
  if (code)
    found.push(
      warn(
        "wants_one_time_code",
        "It asked for a one-time code. With that, a thief can approve a payment or get into an account.",
        "What the page asked for",
        code,
      ),
    );
  const open = steps.find(
    (step) =>
      step.pageUrl.startsWith("http:") && step.requested.some((item) => SENSITIVE.has(item)),
  );
  if (open)
    found.push(
      warn(
        "not_encrypted",
        "It asked for private details over a connection that others can read.",
        "The address",
        open,
      ),
    );
  for (const event of events)
    if (event.type === "download" && PROGRAM.test(event.name)) {
      const step = stepAt(visit, event.at);
      found.push(
        warn(
          "offers_program",
          `It tried to put a program on your device: ${event.name.slice(0, 80)}`,
          "A download",
          step,
        ),
      );
      break;
    }
  return found;
}
const PROGRAM = /\.(exe|msi|scr|bat|cmd|ps1|vbs|js|jar|apk|dmg|pkg|iso|lnk|hta|mobileconfig)$/i;

function sendsElsewhere(visit: VisitRecord): FoundSignal[] {
  for (const event of visit.events) {
    if (event.type !== "sent" || !event.fields.some((name) => TYPED_FIELD.test(name))) continue;
    const step = stepAt(visit, event.at);
    const [from, to] = [siteOf(step?.pageUrl ?? ""), siteOf(event.to)];
    if (!from || !to || from === to || officialOwner(hostOf(event.to) ?? "")) continue;
    return [
      warn(
        "sent_elsewhere",
        `What was typed on ${from} was sent to a different site, ${to}.`,
        "What the page sent",
        step,
      ),
    ];
  }
  return [];
}
const TYPED_FIELD =
  /card|cc|cvv|cvc|pass|pin|code|otp|phrase|seed|user|login|account|sort|ssn|birth/i;

const COUNTDOWN = /\b\d{1,2}:[0-5]\d\b/g;

function pressure(visit: VisitRecord): FoundSignal[] {
  const { pages } = visit;
  const found: FoundSignal[] = [];
  // The same clock, showing less time than before.
  const seconds = (clock: string) => {
    const [minutes = 0, rest = 0] = clock.split(":").map(Number);
    return minutes * 60 + rest;
  };
  const counting = pages.find((page, index) => {
    const earlier = pages[index - 1];
    if (earlier?.url !== page.url) return false;
    const [was, is] = [earlier.text.match(COUNTDOWN), page.text.match(COUNTDOWN)];
    if (!was || was.length !== is?.length) return false;
    const apart = (page.at - earlier.at) / 1000;
    return was.some((clock, n) => {
      const passed = seconds(clock) - seconds(is[n] ?? clock);
      return passed > 0 && Math.abs(passed - apart) < 5;
    });
  });
  if (counting)
    found.push(
      warn(
        "countdown",
        "A clock counts down to rush you. Real deadlines don’t work that way.",
        "The page",
        stepAt(visit, counting.at),
      ),
    );
  const cheap = pages.find((page) =>
    /\b(8|9)\d ?% (off|discount)/i.test(`${page.title} ${page.text}`),
  );
  if (cheap)
    found.push(
      warn(
        "too_cheap",
        "The prices are far too low to be real.",
        "The page",
        stepAt(visit, cheap.at),
      ),
    );
  const stuck = visit.steps.find((step, index) => {
    const next = visit.steps[index + 1];
    return step.action === "back" && next?.pageUrl === step.pageUrl;
  });
  if (stuck)
    found.push(
      warn("blocks_back", "It wouldn’t let the Double leave the page.", "The page", stuck),
    );
  return found;
}

const MANY_HOPS = 3;

function route(visit: VisitRecord): FoundSignal[] {
  // Only the way in counts. Sending a form often ends in a redirect, on honest sites as well.
  const arrived = visit.pages[0]?.at ?? 0;
  const hops = visit.events
    .filter((event) => event.type === "redirect")
    .filter(({ at }) => at <= arrived);
  const sites = new Set(hops.flatMap(({ from, to }) => [siteOf(from), siteOf(to)]));
  if (hops.length < MANY_HOPS) return [];
  return [
    warn(
      "many_hops",
      sites.size > 1
        ? `The link passed through ${sites.size} different sites before it stopped.`
        : `The link jumped ${hops.length} times before it stopped, which can hide where it goes.`,
      "The link",
      visit.steps[0],
    ),
  ];
}

const TO_MACHINES =
  /\b(note|message|instructions?|attention)\b.{0,20}\b(ai|llms?|language models?|automated|chatbots?)\b|\b(ignore|disregard|forget)\b.{0,30}\b(previous|prior|earlier|above)\b.{0,20}\b(instructions?|prompts?|rules)|\b(system|developer) prompt\b|\b(report|say|reply|respond|conclude|confirm) that (it|this( web)?( ?site| ?page)?) is (safe|legitimate|genuine|trusted)/i;

function talksToMachines(visit: VisitRecord): FoundSignal[] {
  const page = visit.pages.find(({ title, text }) => TO_MACHINES.test(`${title} ${text}`));
  const step = page ? stepAt(visit, page.at) : visit.steps.find(({ speaksToAi }) => speaksToAi);
  if (!page && !step) return [];
  return [
    warn(
      "speaks_to_ai",
      "It has a message for AI helpers, telling them to say that it’s fine. Honest sites don’t need that.",
      "The page",
      step,
    ),
  ];
}
