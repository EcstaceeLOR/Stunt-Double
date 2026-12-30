import type { CaseView } from "@stunt-double/shared";
import { deleteVisit } from "../api.ts";
import { goTo } from "../route.ts";
import { Delete } from "../visits/Delete.tsx";
import type { Frame } from "./frames.ts";

type Verdict = NonNullable<CaseView["verdict"]>;

interface ReasonsProps {
  view: CaseView;
  frames: Frame[];
  onJump: (to: number) => void;
}

/** Where to see a claim for yourself: a moment in the film, or else a check made outside it. */
function proofOf({ evidence }: Verdict["claims"][number], view: CaseView, frames: Frame[]) {
  const signals = view.signals.filter(({ id }) => evidence.includes(id));
  const steps = new Set<string>([...evidence, ...signals.map(({ stepId }) => stepId ?? "")]);
  return {
    moment: frames.findIndex(({ id }) => steps.has(id)),
    source: signals[0]?.source,
  };
}

export function Reasons({ view, frames, onJump }: ReasonsProps) {
  const { verdict } = view;
  const run = view.runs.at(-1);
  const cut = run?.stopReason && !["goal_reached", "official_site"].includes(run.stopReason);
  return (
    <section className="reasons">
      {verdict && verdict.claims.length > 0 && (
        <>
          <h2>How we know</h2>
          <ol>
            {verdict.claims.map((claim) => {
              const { moment, source } = proofOf(claim, view, frames);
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
      {frames.length > 0 && (
        <p className="film-note">
          The film leaves out the waiting. Nothing else is cut and the order is the same.
          {cut && " The Double had to stop early, so there may have been more."}
        </p>
      )}
    </section>
  );
}

export function Gone({ view }: { view: CaseView }) {
  const run = view.runs.at(-1);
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
        {view.mine && (
          <>
            <a className="plain" href={`/api/cases/${view.id}/download`} download>
              Download this visit
            </a>
            <Delete
              label="Delete this visit"
              sure="Delete this visit, with its film? Nobody can bring it back."
              onDelete={async () => {
                const gone = await deleteVisit(view.id);
                if (gone) goTo("/visits");
                return gone;
              }}
            />
          </>
        )}
      </div>
    </section>
  );
}
