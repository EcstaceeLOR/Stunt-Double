import type { CaseView, RequestedItem, Takedown } from "@stunt-double/shared";
import { practiceSite } from "@stunt-double/shared/practice";
import { SITE_ADDRESS } from "@stunt-double/shared/site-address";
import { SHORT_NAMES } from "@stunt-double/shared/words";
import { checkLink } from "../links/check-link.ts";
import { organisationNamed } from "../links/named.ts";
import { ORGANISATIONS } from "../links/official-sites.ts";
import { personalDetailsIn } from "../links/personal-details.ts";

type Run = CaseView["runs"][number];

/** An address without anything that could say who it was sent to. */
export function clean(address: string): string {
  const url = new URL(address);
  const { origin, pathname } = new URL(personalDetailsIn(url).cleaned ?? url);
  return origin + pathname;
}

/** Abuse desks write addresses like this, so that no mail filter or careless tap gets in the way. */
export const unlink = (text: string): string =>
  text.replace(SITE_ADDRESS, (address) => {
    const [, scheme = "", host = "", rest = ""] =
      /^([a-z][a-z0-9+.-]*:\/\/)?([^/]*)(.*)$/is.exec(address) ?? [];
    return scheme.replace(/^http/i, "hxxp") + host.replaceAll(".", "[.]") + rest;
  });

const isTheirs = (address: string): boolean => {
  const link = checkLink(address);
  return link.decision !== "refuse" && !link.official;
};

/** Which company the page pretends to be, if that is one we know. */
function copied({ steps }: Run, signals: CaseView["signals"]): Takedown["brand"] {
  const found = new Set(signals.map(({ kind }) => kind));
  const names = steps.flatMap(({ pageUrl, pageTitle }) => {
    const link = checkLink(pageUrl);
    return [
      link.decision !== "refuse" && found.has("imitates_brand") ? link.imitates : null,
      found.has("brand_mismatch") ? organisationNamed(pageTitle) : null,
    ];
  });
  const brand = ORGANISATIONS.find(({ name }) => names.includes(name));
  const [site] = brand?.sites ?? [];
  return brand && site ? { name: brand.name, site } : null;
}

/**
 * What a company needs to know to take the page down. Every line was seen by the Double or found
 * by a check, and nothing in it is about the person. Null when this wasn’t a scam for certain.
 */
export function writeReport(view: CaseView): Omit<Takedown, "contacts"> | null {
  const run = view.runs.at(-1);
  if (view.verdict?.outcome !== "scam" || !run) return null;
  const steps = run.steps.filter(({ pageUrl }) => isTheirs(pageUrl));
  const asking = steps.filter(({ requested }) => requested.length > 0);
  const worst = asking.find(({ id }) => id === view.verdict?.turningPoint) ?? asking.at(-1);
  const page = clean(worst?.pageUrl ?? steps.at(-1)?.pageUrl ?? view.url);
  const addresses = new Set([page, ...[view.url, ...asking.map((s) => s.pageUrl)].map(clean)]);

  const known = new Set<RequestedItem>(["other"]);
  const moments = asking.flatMap(({ at, requested }) => {
    const fresh = requested.filter((item) => !known.has(item));
    for (const item of fresh) known.add(item);
    const time = new Date(run.startedAt + at).toISOString().slice(11, 19);
    return fresh.length > 0
      ? [`${time}  It asked for: ${fresh.map((item) => SHORT_NAMES[item]).join(", ")}`]
      : [];
  });
  const reasons = view.signals.filter(({ state }) => state === "warning");
  const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" });

  const parts = [
    "Hello,",
    "This page tricks people into handing over their details. Please take it down.",
    [...addresses].slice(0, 5).join("\n"),
    moments.length > 0 &&
      [`What happened on ${day.format(run.startedAt)}, in UTC:`, ...moments].join("\n"),
    reasons.length > 0 &&
      ["Why it is a scam:", ...reasons.map(({ summary }) => `- ${summary}`)].join("\n"),
    "It was opened on a separate computer, and only made-up details were typed in. I can send a screenshot of each step.",
    "Thank you.",
  ];
  return {
    practice: practiceSite(view.url) !== null,
    page,
    subject: `Scam page at ${unlink(new URL(page).host)}`,
    text: unlink(parts.filter((part) => part !== false).join("\n\n")),
    brand: copied(run, view.signals),
  };
}
