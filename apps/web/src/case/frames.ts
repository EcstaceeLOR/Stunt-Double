import type { RequestedItem, SharedVisit, Step } from "@stunt-double/shared";
import { SHORT_NAMES } from "@stunt-double/shared/words";

export type RunOf = SharedVisit["runs"][number];

/** Something the page got out of the Double, with the made-up answer it was given. */
export interface Taken {
  item: RequestedItem;
  name: string;
  answer: string | null;
}

/** One moment of the replay. */
export interface Frame {
  id: Step["id"];
  /** Seconds since the Double set off. */
  second: number;
  note: string;
  requested: RequestedItem[];
  picture: string | null;
  target: Step["target"];
  /** Set when the Double refused to go further. */
  refused: boolean;
  /** Everything handed over up to and including this moment. */
  taken: Taken[];
}

/** `media` is where the pictures of this visit are. */
export function framesOf(media: string, run: RunOf | undefined): Frame[] {
  if (!run) return [];
  const pictures = run.media.filter(({ kind }) => kind === "screenshot");
  let picture: string | null = null;
  let taken: Taken[] = [];
  return run.steps.map((step) => {
    const own = pictures.find(({ at }) => at === step.at);
    // A picture that could not be saved is stood in for by the one before it.
    if (own) picture = `${media}/${own.id}`;
    const known = new Set(taken.map(({ item }) => item));
    const added = step.handedOver
      .filter((item) => item !== "other" && !known.has(item))
      .map((item) => ({ item, name: SHORT_NAMES[item], answer: step.target?.typed ?? null }));
    if (added.length > 0) taken = [...taken, ...added];
    return {
      id: step.id,
      second: Math.round(step.at / 1000),
      note: step.note,
      requested: step.requested,
      picture,
      target: step.target,
      refused: step.blockedBy !== null,
      taken,
    };
  });
}

/** Long enough to read what was typed. Waiting for the page to load is left out altogether. */
export const holdFor = ({ target }: Frame): number => (target?.typed ? 2300 : 1700);
