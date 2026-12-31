import type { CaseView } from "@stunt-double/shared";
import { inWords, OUTCOME_NAMES, thingsIn } from "@stunt-double/shared/words";
import type { Mood } from "../design/palette.ts";

export interface Headline {
  title: string;
  text: string | null;
}

const QUEUE = (ahead: number): string =>
  ahead === 1
    ? "One visit is ahead of yours. It starts by itself."
    : `${ahead} visits are ahead of yours. It starts by itself.`;

/** Whether a Double has already been there and back. One that was cut off doesn’t count. */
export const secondLook = ({
  runs,
}: {
  runs: Pick<CaseView["runs"][number], "stopReason">[];
}): boolean => runs.filter(({ stopReason }) => stopReason !== "interrupted").length > 1;

type Step = CaseView["runs"][number]["steps"][number];

/** Anything longer fills the arena with letters, and nobody has the time to read it there. */
const LONGEST_TITLE = 60;

/** The page asks for nothing yet. What the Double makes of it can take a few sentences. */
function lookingRound({ note, action, target }: Step): Headline {
  const said = /[.!?]$/.test(note) ? note : `${note}.`;
  if (said.length <= LONGEST_TITLE) return { title: said, text: null };
  const label = action === "click" ? target?.label.trim() : undefined;
  return {
    title:
      label && label.length <= LONGEST_TITLE / 2
        ? `The Double taps “${label}”.`
        : "The Double is looking round.",
    text: said,
  };
}

/** What is going on right now, in the fewest words. */
export function headlineOf(view: CaseView): Headline {
  const run = view.runs.at(-1);
  const step = run?.steps.at(-1);
  switch (view.status) {
    case "received":
    case "checking":
      return { title: "Looking at the link.", text: null };
    case "awaiting_confirmation":
      return {
        title: "Opening this could set something off.",
        text:
          view.link.decision === "refuse"
            ? view.link.message
            : view.link.concerns.map(({ message }) => message).join(" "),
      };
    case "queued":
      return {
        title: "The Double is waiting to go.",
        text: view.ahead ? QUEUE(view.ahead) : "It goes in a moment.",
      };
    case "running":
      break;
    case "analysing":
      return { title: "Watching the film back.", text: "The Double is out. The verdict is next." };
    case "failed":
      return { title: "The visit didn’t work.", text: view.failureReason };
    case "cancelled":
      return { title: "You called it off.", text: "The Double was destroyed." };
    case "ready":
      return view.verdict
        ? { title: `${OUTCOME_NAMES[view.verdict.outcome]}.`, text: view.verdict.headline }
        : { title: "There is no verdict.", text: null };
  }
  if (!step && secondLook(view))
    return {
      title: "It may be hiding.",
      text: "The page showed the Double next to nothing. Another one goes in, with another phone.",
    };
  switch (run?.stages.at(-1)?.stage) {
    case "visiting": {
      if (!step)
        return { title: "The Double tapped the link.", text: "Waiting for the page to open." };
      // One thing at a time, so the headline keeps up with the glove.
      const asked = step.handedOver.length > 0 ? step.handedOver : step.requested;
      const wanted = thingsIn(asked.filter((item) => item !== "other"));
      return wanted.length > 0
        ? { title: `It wants ${inWords(wanted.slice(0, 2))}.`, text: "The Double makes it all up." }
        : lookingRound(step);
    }
    case "saving":
    case "destroying":
    case "destroyed":
      return { title: "Getting the Double out.", text: "Its computer is being destroyed." };
    case "waking":
      return { title: "Waking the Double.", text: "It has a new name and a card that isn’t real." };
    default:
      return { title: "Making a Double.", text: "A brand-new computer, just for this link." };
  }
}

type Outcome = NonNullable<CaseView["verdict"]>["outcome"];
export const moodOf = ({ verdict }: { verdict: { outcome: Outcome } | null }): Mood =>
  !verdict || verdict.outcome === "nothing_bad_this_time" ? "ordinary" : verdict.outcome;

export const STAGES = ["Make a Double", "Wake it up", "Send it in", "Destroy it"] as const;

/** How many of those are done. The next one is under way. */
export function stagesDone(view: CaseView): number {
  switch (view.runs.at(-1)?.stages.at(-1)?.stage) {
    case undefined:
    case "copying":
      return 0;
    case "waking":
      return 1;
    case "visiting":
    case "saving":
      return 2;
    case "destroying":
      return 3;
    case "destroyed":
      return 4;
  }
}
