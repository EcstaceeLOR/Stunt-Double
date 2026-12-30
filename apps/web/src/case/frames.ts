import type { RequestedItem, SharedVisit, Step } from "@stunt-double/shared";
import { narrate } from "@stunt-double/shared/narration";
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
  /** What is said about it, out loud and as a caption. */
  line: string;
  requested: RequestedItem[];
  picture: string | null;
  target: Step["target"];
  /** Everything handed over up to and including this moment. */
  taken: Taken[];
}

/** `from` is where this visit is on the server. */
export function framesOf(
  from: string,
  run: RunOf | undefined,
  verdict: SharedVisit["verdict"] = null,
): Frame[] {
  if (!run) return [];
  const lines = narrate({ run, verdict });
  const pictures = run.media.filter(({ kind }) => kind === "screenshot");
  let picture: string | null = null;
  let taken: Taken[] = [];
  return run.steps.map((step, n) => {
    const own = pictures.find(({ at }) => at === step.at);
    // A picture that could not be saved is stood in for by the one before it.
    if (own) picture = `/api${from}/media/${own.id}`;
    const known = new Set(taken.map(({ item }) => item));
    const added = step.handedOver
      .filter((item) => item !== "other" && !known.has(item))
      .map((item) => ({ item, name: SHORT_NAMES[item], answer: step.target?.typed ?? null }));
    if (added.length > 0) taken = [...taken, ...added];
    return {
      id: step.id,
      second: Math.round(step.at / 1000),
      line: lines[n] ?? step.note,
      requested: step.requested,
      picture,
      target: step.target,
      taken,
    };
  });
}
