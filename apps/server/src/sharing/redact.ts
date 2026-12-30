import { type CaseView, SharedVisit } from "@stunt-double/shared";
import { practiceSite } from "@stunt-double/shared/practice";

/** Anything that reads as an address, with whatever comes before and after the name of the site. */
const ADDRESS =
  /(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[\p{L}\d_-]+\.)+(?:xn--[a-z0-9-]+|\p{L}{2,24})(?![\p{L}\d])(?::\d+)?(?:\/(?:[^\s"'<>”’)]*[^\s"'<>”’).,;:!?])?)?/giu;

/** Enough to recognise the site by, and too little to go there. */
export function blur(address: string): string {
  const host = address
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, "")
    .replace(/[/:?#].*$/s, "")
    .replace(/^www\./i, "")
    .toLowerCase();
  const labels = host.split(".");
  const end = labels.pop() ?? "";
  return `${labels.join(".").slice(0, 3)}•••.${end}`;
}

/** Blurs every address in a text. */
export const blurAll = (text: string): string => text.replace(ADDRESS, blur);

/**
 * What others get to see of a visit: the film and the verdict. The message it came in, the address
 * and anything that would lead someone there stay behind.
 */
export function sharedVisit(view: CaseView): SharedVisit {
  const host = view.link.decision === "refuse" ? "" : view.link.host;
  const practice = practiceSite(view.url) !== null;
  const hide = practice ? (text: string) => text : blurAll;
  return SharedVisit.parse({
    createdAt: view.createdAt,
    practice,
    address: hide(host),
    runs: view.runs.map((run) => ({
      ...run,
      steps: run.steps.map(({ pageUrl: _, ...step }) => ({
        ...step,
        note: hide(step.note),
        pageTitle: hide(step.pageTitle),
        target: step.target && { ...step.target, label: hide(step.target.label) },
      })),
    })),
    signals: view.signals.map((signal) => ({ ...signal, summary: hide(signal.summary) })),
    verdict: view.verdict && {
      ...view.verdict,
      headline: hide(view.verdict.headline),
      claims: view.verdict.claims.map((claim) => ({ ...claim, text: hide(claim.text) })),
    },
  });
}
