import type { LinkCheck } from "@stunt-double/shared";
import { officialOwner } from "../links/check-link.ts";
import type { FoundSignal } from "./from-visit.ts";
import { SENSITIVE, type VisitRecord } from "./visit-record.ts";

/** Signs that a site may show others something it didn’t show us. None of them proves a scam. */
const HIDING = new Set([
  "shows_nothing",
  "turned_away",
  "blocks_region",
  "checks_for_people",
  "sent_to_famous_site",
  "changes_its_face",
]);
export const mayBeHiding = (signals: { kind: string }[]): boolean =>
  signals.some(({ kind }) => HIDING.has(kind));

const REGION =
  /\b(not|isn.t|un)[ -]?(available|accessible|offered|supported) (in|from|to) (your|this) (country|region|location|area)\b|\b(access|visitors?) from your (country|region|location)\b/i;

/** Fewer words than this is a page with nothing on it, whatever its picture shows. */
const NEXT_TO_NOTHING = 8;

/** What suggests that this visit was not shown the real thing. */
export function hiding(visit: VisitRecord, link: LinkCheck): FoundSignal[] {
  const { pages, steps, events, reason } = visit;
  const [first, last] = [pages[0], pages.at(-1)];
  const note = (kind: string, summary: string): FoundSignal => ({
    kind,
    state: "unknown",
    summary,
    source: "What it showed the Double",
    stepId: steps.at(-1)?.id ?? null,
  });
  if (reason === "captcha")
    return [
      note(
        "checks_for_people",
        "It checks whether you’re a real person. The Double doesn’t cheat its way past that.",
      ),
    ];
  if (!first || !last || link.decision === "refuse") return [];
  // A well-known site that turns our Double away is being careful, not sneaky.
  if (link.official && !link.anyoneCanPost) return [];

  const words = new Set(pages.map(({ title, text }) => `${title} ${text}`));
  const read = [...words].join(" ").split(/\s+/).filter(Boolean).length;
  const touched = steps.some(({ action }) => action !== "finish" && action !== "wait");
  const status = events.findLast((event) => event.type === "page" && event.at <= first.at);
  if (status?.type === "page" && (status.status ?? 200) >= 400)
    return [note("turned_away", `It answered with an error (${status.status}) and no site.`)];
  if (read < NEXT_TO_NOTHING && !touched)
    return [
      note("shows_nothing", "The page was empty. Some traps show that to anyone they doubt."),
    ];
  if (pages.some(({ text }) => REGION.test(text)))
    return [note("blocks_region", "It says it isn’t available where the Double came from.")];

  const owner = officialOwner(new URL(last.url).hostname);
  const asked = steps.some((step) => step.requested.some((item) => SENSITIVE.has(item)));
  // A shortened link says nothing about where it goes, so ending up somewhere famous is ordinary.
  if (owner && !asked && !link.shortened && pages.length > 0)
    return [
      note(
        "sent_to_famous_site",
        `It sent the Double on to the real site of ${owner}. Traps do that with anyone they doubt.`,
      ),
    ];
  return [];
}

/** Whether to go again as someone else. A check for real people is respected, not tried again. */
export const worthAnotherLook = (visit: VisitRecord, link: LinkCheck): boolean =>
  visit.reason === "site_unreachable" ||
  hiding(visit, link).some(({ kind }) => kind !== "checks_for_people");

/** Sets two visits to the same link side by side. */
export function compare(one: VisitRecord, other: VisitRecord, link: LinkCheck): FoundSignal | null {
  const [hid, showed] = worthAnotherLook(one, link) ? [one, other] : [other, one];
  if (!worthAnotherLook(hid, link) || worthAnotherLook(showed, link)) return null;
  if (showed.pages.length === 0 || showed.reason === "captcha") return null;
  return {
    kind: "changes_its_face",
    state: "warning",
    summary:
      "It showed one Double next to nothing and another one a whole page. Honest sites rarely do that.",
    source: "Two visits, side by side",
    stepId: showed.steps[0]?.id ?? null,
  };
}
