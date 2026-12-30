import type { Alert, RunReport } from "@stunt-double/shared";
import type { LastBackup } from "../backup/last.ts";
import type { CallOutcome } from "../model/model-client.ts";

export interface Facts {
  /** The newest first. */
  runs: RunReport[];
  /** Doubles that should be gone, but are not. */
  leftOver: number;
  spentUsd: number;
  capUsd: number;
  /** How the last questions to the model went, the newest first. */
  lastCalls: CallOutcome[];
  lastBackup: LastBackup | null;
  /** When Home may no longer make Doubles. */
  passesEndAt: number | null;
  now: number;
}

const DAY = 24 * 60 * 60_000;
const IN_A_ROW = 3;
const RENEW_DAYS = 10;
const NEARLY = 0.8;
const usd = (amount: number) => `$${amount.toFixed(2)}`;

/** Everything that somebody should look at. An empty list means that all is well. */
export function whatIsWrong(facts: Facts): Omit<Alert, "since">[] {
  const { runs, leftOver, spentUsd, capUsd, lastCalls, lastBackup, passesEndAt, now } = facts;
  const found: Omit<Alert, "since">[] = [];

  const over = runs.filter(({ ended }) => ended !== null && ended !== "cancelled");
  const [newest] = over;
  const recent = over.slice(0, 10);
  const failed = recent.filter((run) => run.failed).length;
  const inARow = over.length >= IN_A_ROW && over.slice(0, IN_A_ROW).every((run) => run.failed);
  if (newest && (inARow || (recent.length >= 6 && failed >= recent.length / 2)))
    found.push({
      kind: "failing",
      text: `${failed} of the last ${recent.length} visits failed because of us. Look for the runs marked as failed below, and for their names in the logs.`,
    });

  if (leftOver > 0)
    found.push({
      kind: "left_over",
      text: `${leftOver === 1 ? "One Double is" : `${leftOver} Doubles are`} still there long after the visit. Home keeps trying. If this doesn’t go away, destroy what starts with double-run in the Sprites dashboard.`,
    });

  if (spentUsd >= capUsd)
    found.push({
      kind: "spending",
      text: `Claude has used up the ${usd(capUsd)} for one day. Only practice visits start until some of it is a day old.`,
    });
  else if (spentUsd >= capUsd * NEARLY)
    found.push({
      kind: "spending",
      text: `Claude has cost ${usd(spentUsd)} in the last 24 hours. At ${usd(capUsd)}, only practice visits go on.`,
    });

  if (lastCalls.length >= IN_A_ROW && lastCalls.every((outcome) => outcome === "failed"))
    found.push({
      kind: "no_model",
      text: "Claude isn’t answering, so only practice visits work. Check the connector on Fly and the credit in the Claude Console.",
    });

  if (lastBackup && (lastBackup.problem !== null || lastBackup.at < now - 2 * DAY))
    found.push({
      kind: "backup",
      text: `The nightly backup ${lastBackup.problem === null ? "hasn’t run for two days" : "didn’t work"}. Look at docs/fly.md, and run npm run fly:backup to have one in the meantime.`,
    });

  const days = passesEndAt === null ? null : Math.floor((passesEndAt - now) / DAY);
  if (days !== null && days < RENEW_DAYS)
    found.push({
      kind: "passes",
      text: `${days < 0 ? "Home may no longer make Doubles." : `In ${days} days, Home may no longer make Doubles.`} Run npm run fly:template to renew that.`,
    });
  return found;
}
