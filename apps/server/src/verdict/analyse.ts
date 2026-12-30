import type { CaseId, RunId } from "@stunt-double/shared";
import { practiceSite } from "@stunt-double/shared/practice";
import { checkLink } from "../links/check-link.ts";
import type { Log } from "../log.ts";
import { fingerprint } from "../seen-before/fingerprint.ts";
import type { Fingerprints } from "../seen-before/fingerprints.ts";
import { signalsFrom } from "../signals/from-visit.ts";
import { compare, hiding } from "../signals/hiding.ts";
import { lookUp } from "../signals/look-up.ts";
import { mainRun } from "../signals/main-run.ts";
import { readVisit, SENSITIVE, type VisitRecord } from "../signals/visit-record.ts";
import type { CaseStore } from "../store/case-store.ts";
import type { EvidenceFiles } from "../store/evidence-files.ts";
import type { Asked } from "./judge.ts";
import { type Case, type Draft, withoutModel } from "./rules.ts";

export interface AnalyseOptions {
  store: CaseStore;
  files: EvidenceFiles;
  /** Weighs up a visit with the model’s help. */
  judge: (facts: Asked, run: RunId) => Promise<Draft>;
  lookUp?: typeof lookUp;
  /** The scams we have seen so far. */
  prints: Fingerprints;
  changed: (id: CaseId) => void;
  log: Log;
}

/** Turns a recorded visit into a verdict. Works from what was saved, so it can be done again. */
export async function analyse(id: CaseId, options: AnalyseOptions): Promise<void> {
  const { store, files, prints, changed, log } = options;
  const runs = store.runs(id);
  const run = mainRun(store, runs);
  if (!run) throw new Error("There is no visit to judge");
  const { url, message } = store.getCase(id);
  const visit = await readVisit(store, files, run);
  // Practice addresses are in no register, so there is nothing to look up.
  const practice = practiceSite(url) !== null;
  const place = hostThatMatters(visit) ?? hostOf(url);
  const host = practice ? null : place;

  const link = checkLink(url);
  const others = await Promise.all(
    runs
      .filter((one) => one !== run && one.stopReason !== "interrupted")
      .map((one) => readVisit(store, files, one)),
  );
  const found = [
    ...signalsFrom(visit),
    ...hiding(visit, link),
    ...others.flatMap((other) => compare(visit, other, link) ?? []),
    ...(host ? await (options.lookUp ?? lookUp)(host) : []),
  ];
  const sighting = { caseId: id, host: place ?? url, practice, print: fingerprint(visit) };
  const before = await prints.recognise(sighting);
  if (before) found.push(before);
  store.forgetSignals(id);
  const signals = found.map((signal) => store.addSignal({ ...signal, caseId: id }));
  changed(id);

  const facts: Case = {
    visit,
    signals,
    official: link.decision === "refuse" || link.anyoneCanPost ? null : link.official,
  };
  const draft = await options
    .judge({ ...facts, message, language: store.languageOf(id) }, run.id)
    .catch((error: unknown) => {
      log.warn(`${run.id} was judged from the facts alone: ${String(error)}`);
      return withoutModel(facts, practice);
    });
  const { outcome } = store.saveVerdict({ ...draft, caseId: id });
  if (outcome === "scam") prints.keep(sighting);
  store.moveCase(id, "ready");
  changed(id);
  if (outcome === "scam") void prints.sync();
}

function hostOf(url: string): string | null {
  const link = checkLink(url);
  return link.decision === "refuse" ? null : new URL(link.url).hostname;
}

/** Where private things were asked for, or else where the visit ended. */
function hostThatMatters({ steps, pages }: VisitRecord): string | null {
  const asking = steps.find((step) => step.requested.some((item) => SENSITIVE.has(item)));
  return hostOf(asking?.pageUrl ?? pages.at(-1)?.url ?? "");
}
