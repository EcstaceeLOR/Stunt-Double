import type { RunReport, StopReason } from "@stunt-double/shared";
import { OUTCOME_NAMES } from "@stunt-double/shared/words";

const ENDED: Record<StopReason, string> = {
  goal_reached: "Saw it all",
  page_looped: "The page went in circles",
  step_limit: "Reached the most steps",
  time_limit: "Ran out of time",
  budget_limit: "Ran out of money",
  captcha: "Met a check for real people",
  needs_real_person: "Needed a real person",
  needs_real_payment: "Needed a real payment",
  official_site: "Ended on an official site",
  site_unreachable: "The site didn’t open",
  cancelled: "Called off",
  interrupted: "Home restarted",
  double_lost: "The Double stopped answering",
  could_not_decide: "Claude didn’t answer",
  internal_error: "Something broke",
};

const seconds = (ms: number | null): string => (ms === null ? "" : `${(ms / 1000).toFixed(1)} s`);

/** Enough about each visit to find it in the logs, and nothing about what was in it. */
export function Runs({ runs, release }: { runs: RunReport[]; release: string }) {
  return (
    <section className="reasons">
      <h2>The last visits</h2>
      {runs.length === 0 ? (
        <p className="film-note">There haven’t been any yet.</p>
      ) : (
        <div className="scroll" tabIndex={0} role="region" aria-label="The last visits">
          <table className="runs">
            <thead>
              <tr>
                <th scope="col">Started</th>
                <th scope="col">How it ended</th>
                <th scope="col">Verdict</th>
                <th scope="col">Double ready in</th>
                <th scope="col">On the page</th>
                <th scope="col">Destroyed in</th>
                <th scope="col">Steps</th>
                <th scope="col">Claude</th>
                <th scope="col">Name in the logs</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((run) => (
                <tr key={run.run} className={run.failed ? "failed" : ""}>
                  <th scope="row">
                    {new Date(run.startedAt).toLocaleTimeString(undefined, { timeStyle: "short" })}
                    {run.practice && <small> practice</small>}
                  </th>
                  <td>
                    {run.failed && <b>Failed. </b>}
                    {run.ended ? ENDED[run.ended] : "Still going"}
                  </td>
                  <td>{run.outcome && OUTCOME_NAMES[run.outcome]}</td>
                  <td>{seconds(run.ready)}</td>
                  <td>{seconds(run.visit)}</td>
                  <td>{seconds(run.cleanUp)}</td>
                  <td>{run.steps}</td>
                  <td>{run.modelCalls > 0 ? `$${run.costUsd.toFixed(3)}` : "Not used"}</td>
                  <td>
                    <code>{run.run}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="film-note">Version {release} is running.</p>
    </section>
  );
}
