import { type CaseId, isFinal } from "@stunt-double/shared";
import type { Log } from "../log.ts";
import type { CaseStore } from "../store/case-store.ts";
import type { EvidenceFiles } from "../store/evidence-files.ts";

export interface Memory {
  store: CaseStore;
  files: EvidenceFiles;
}

const DAY_MS = 24 * 60 * 60_000;

/** Deletes a visit with every picture and video in it. One that is still going on is left alone. */
export async function forget({ store, files }: Memory, id: CaseId): Promise<boolean> {
  if (!isFinal(store.getCase(id).status)) return false;
  const kept = store.runs(id).flatMap((run) => store.evidence(run.id).map(({ sha256 }) => sha256));
  store.deleteCase(id);
  // Two visits can have seen exactly the same picture, so it goes with the last of them.
  for (const sha256 of new Set(kept)) if (!store.usesFile(sha256)) await files.remove(sha256);
  return true;
}

/** Runs by itself. Also clears away files that lost their visit, for example in a power cut. */
export async function forgetOld(
  memory: Memory & { keepDays: number; log: Log },
  now = Date.now(),
): Promise<void> {
  const { store, files, keepDays, log } = memory;
  const old = store.casesBefore(now - keepDays * DAY_MS);
  let gone = 0;
  for (const id of old) if (await forget(memory, id)) gone++;
  if (gone > 0) log.info(`Deleted ${gone} visits older than ${keepDays} days`);
  for (const { sha256, changedAt } of await files.all())
    if (changedAt < now - DAY_MS && !store.usesFile(sha256)) await files.remove(sha256);
}
