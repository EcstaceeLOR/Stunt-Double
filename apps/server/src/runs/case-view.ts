import { type CaseId, CaseView, RunView } from "@stunt-double/shared";
import type { FollowUps } from "../mail/follow-ups.ts";
import { checkLink } from "../links/check-link.ts";
import type { ShareStore } from "../sharing/share-store.ts";
import { mainRun } from "../signals/main-run.ts";
import type { CaseStore } from "../store/case-store.ts";
import type { RunQueue } from "./run-queue.ts";

/** The evidence a browser may ask for. The page's own words are only ever shown as part of a case. */
const FILMED = new Set(["screenshot", "video"]);

interface Known {
  store: CaseStore;
  queue: RunQueue;
  shares: ShareStore;
  followUps?: FollowUps;
}

/** Everything there is to know about a visit, for whoever it belongs to. */
export const viewOf =
  ({ store, queue, shares, followUps }: Known) =>
  (id: CaseId): CaseView => {
    const found = store.getCase(id);
    const verdict = store.verdict(id);
    // The pages show the last one: whatever is going on now, and afterwards the one that counted.
    const all = store.runs(id);
    const main = verdict ? mainRun(store, all) : undefined;
    const runs = main ? [...all.filter((run) => run !== main), main] : all;
    return CaseView.parse({
      ...found,
      link: checkLink(found.url),
      ahead: queue.ahead(id),
      runs: runs.map((run) =>
        RunView.parse({
          ...run,
          stages: store.stages(run.id),
          steps: store.steps(run.id),
          media: store.evidence(run.id).filter(({ kind }) => FILMED.has(kind)),
        }),
      ),
      signals: store.signals(id),
      verdict,
      share: shares.of(id),
      watching: followUps?.of(id) ?? null,
    });
  };
