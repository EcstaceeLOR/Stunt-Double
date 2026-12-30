import type { SharedVisit } from "@stunt-double/shared";
import type { ReactNode } from "react";
import { goTo } from "../route.ts";
import type { Frame, RunOf } from "./frames.ts";
import { secondLook } from "./headline.ts";

type Visit = Pick<SharedVisit, "runs" | "signals" | "verdict">;
type Verdict = NonNullable<Visit["verdict"]>;

interface ReasonsProps {
  visit: Visit;
  frames: Frame[];
  /** The moment that is on the screen. */
  at: number;
  onJump: (to: number) => void;
}

/** Where to see a claim for yourself: a moment in the film, or else a check made outside it. */
function proofOf({ evidence }: Verdict["claims"][number], visit: Visit, frames: Frame[]) {
  const signals = visit.signals.filter(({ id }) => evidence.includes(id));
  const steps = new Set<string>([...evidence, ...signals.map(({ stepId }) => stepId ?? "")]);
  return {
    moment: frames.findIndex(({ id }) => steps.has(id)),
    source: signals[0]?.source,
  };
}

export function Reasons({ visit, frames, at, onJump }: ReasonsProps) {
  const { verdict } = visit;
  const before = visit.signals.find(({ kind }) => kind === "seen_before");
  const run = visit.runs.at(-1);
  const twice = secondLook(visit);
  const cut = run?.stopReason && !["goal_reached", "official_site"].includes(run.stopReason);
  return (
    <section className="reasons">
      {verdict && verdict.claims.length > 0 && (
        <>
          <h2>How we know</h2>
          <ol>
            {verdict.claims.map((claim) => {
              const { moment, source } = proofOf(claim, visit, frames);
              return (
                <li key={claim.text}>
                  <p>{claim.text}</p>
                  {moment >= 0 ? (
                    <button type="button" className="plain" onClick={() => onJump(moment)}>
                      Show me
                    </button>
                  ) : (
                    source && <small>From {source}</small>
                  )}
                </li>
              );
            })}
          </ol>
        </>
      )}
      {before && <p className="before">{before.summary}</p>}
      {frames.length > 0 && (
        <p className="film-note">
          The film leaves out the waiting. Nothing else is cut and the order is the same.
          {twice &&
            " Two Doubles went in, because the page looked as if it was hiding. This is the one that saw more."}
          {cut && " The Double had to stop early, so there may have been more."}
        </p>
      )}
      {frames.length > 0 && (
        <details className="script">
          <summary>Read the film instead</summary>
          <ol>
            {frames.map(({ id, line }, n) => (
              <li key={id}>
                <button
                  type="button"
                  {...(n === at ? { "aria-current": "true" as const } : {})}
                  onClick={() => onJump(n)}
                >
                  {line}
                </button>
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}

export function Gone({ run, children }: { run: RunOf | undefined; children: ReactNode }) {
  const life = run?.finishedAt ? Math.round((run.finishedAt - run.startedAt) / 1000) : null;
  return (
    <section className="reasons">
      <h2>{life === null ? "The Double is gone." : `The Double lived for ${life} seconds.`}</h2>
      <p className="film-note">
        Its computer has been destroyed, with everything the page left on it. The name, card and
        codes it gave were made up.
      </p>
      <div className="after">
        <button type="button" className="go" onClick={() => goTo("/")}>
          Check another message
        </button>
        {children}
      </div>
    </section>
  );
}
