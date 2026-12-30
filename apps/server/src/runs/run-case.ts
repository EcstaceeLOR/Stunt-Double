import type { CaseId, CaseStatus, Run, RunId, Stage, VisitRequest } from "@stunt-double/shared";
import { practiceSite } from "@stunt-double/shared/practice";
import { Recorder } from "../evidence/recorder.ts";
import { type Decide, runVisit, type VisitEnd, type VisitOptions } from "../agent/visit.ts";
import { type Doubles, newDoubleName } from "../doubles/doubles.ts";
import { checkLink } from "../links/check-link.ts";
import type { Log } from "../log.ts";
import { likelyCountry } from "../personas/country.ts";
import { makePersona } from "../personas/persona.ts";
import { worthAnotherLook } from "../signals/hiding.ts";
import { readVisit } from "../signals/visit-record.ts";
import type { CaseStore } from "../store/case-store.ts";
import type { EvidenceFiles } from "../store/evidence-files.ts";

export interface RunCaseOptions {
  store: CaseStore;
  files: EvidenceFiles;
  doubles: Doubles;
  decideFor: (run: RunId, visit: { practice: boolean; language: string }) => Decide;
  emailDomain: string;
  /** A mailbox that was made for this visit, so that the scammer can write to it. */
  mailboxFor?: (id: CaseId) => string | null;
  limits: VisitOptions["limits"];
  /** Called whenever there is something new to show about a case. */
  changed: (id: CaseId) => void;
  log: Log;
}

type End = Pick<VisitEnd, "reason" | "error">;

/**
 * Runs one case. If the page looks as if it is hiding, a new Double goes in once more with a
 * different phone, and both visits are kept to be compared.
 */
export async function runCase(
  id: CaseId,
  cancelled: AbortSignal,
  options: RunCaseOptions,
): Promise<void> {
  const { store, files, changed } = options;
  store.moveCase(id, "running");
  changed(id);

  const { url } = store.getCase(id);
  const first = await sendDouble(id, "phone", cancelled, options);
  let [next, why] = whatNow(first.end, store.steps(first.run.id).length);
  if (next === "analysing") {
    const seen = await readVisit(store, files, first.run);
    if (worthAnotherLook(seen, checkLink(url))) {
      const second = await sendDouble(id, "other_phone", cancelled, options);
      if (second.end.reason === "cancelled") [next, why] = ["cancelled", null];
    }
  }
  store.moveCase(id, next, why);
  changed(id);
}

/**
 * One Double, one visit: copy, wake, visit, destroy. The Double is destroyed however the visit
 * ends, and nothing goes on until that has been done.
 */
async function sendDouble(
  id: CaseId,
  device: VisitRequest["device"],
  cancelled: AbortSignal,
  options: RunCaseOptions,
): Promise<{ run: Run; end: End }> {
  const { store, doubles, changed, log } = options;
  const { url, message } = store.getCase(id);
  const link = checkLink(url);
  if (link.decision === "refuse") throw new Error("A refused link got into the queue");
  const template = await doubles.template();
  const persona = makePersona({
    country: likelyCountry(link, message),
    emailDomain: options.emailDomain,
    email: options.mailboxFor?.(id) ?? null,
  });
  // Written down before it exists, so a crash can never leave a Double nobody knows about.
  const name = newDoubleName();
  const run = store.startRun(id, { name, templateVersion: template, persona });
  const enter = (stage: Stage) => {
    store.addStage(run.id, stage);
    changed(id);
  };

  const recorder = new Recorder({
    store,
    files: options.files,
    runId: run.id,
    saved: () => {
      changed(id);
    },
    onProblem: (problem) => {
      log.warn(`${run.id}: ${problem}`);
    },
  });

  const visit = async (): Promise<End> => {
    try {
      enter("copying");
      // Never cut short, because a copy that finishes after it was given up on would be left behind.
      await doubles.copy(name, template);
      cancelled.throwIfAborted();
      enter("waking");
      const double = await doubles.wake(name, cancelled);
      enter("visiting");
      const end = await runVisit({
        double,
        decide: options.decideFor(run.id, {
          practice: practiceSite(link.url) !== null,
          language: store.languageOf(id),
        }),
        persona,
        request: {
          url: link.withoutPersonalDetails ?? link.url,
          device,
          locale: persona.locale,
          timezone: persona.timezone,
        },
        limits: options.limits,
        cancelled,
        onPage: (page) => {
          recorder.page(page);
        },
        onStep: (step) => {
          store.addStep({ ...step, runId: run.id });
          changed(id);
        },
      });
      if (!cancelled.aborted && end.reason !== "double_lost") {
        enter("saving");
        const summary = await double.finish().catch(() => null);
        if (summary) await recorder.videos(summary, (file) => double.recording(file));
      }
      return end;
    } catch (error) {
      if (cancelled.aborted) return { reason: "cancelled", error: null };
      return { reason: "double_lost", error: error as Error };
    }
  };

  let end: End = { reason: "internal_error", error: null };
  try {
    end = await visit();
  } finally {
    await recorder.done();
    enter("destroying");
    try {
      await doubles.destroy(name);
      enter("destroyed");
    } catch (error) {
      log.error(`${name} could not be destroyed: ${String(error)}`);
    }
    store.finishRun(run.id, end.reason);
  }
  if (end.error) log.error(`${run.id} ended with ${end.reason}: ${String(end.error)}`);
  changed(id);
  return { run: store.getRun(run.id), end };
}

const BROKEN: Partial<Record<VisitEnd["reason"], string>> = {
  double_lost: "The Double stopped working before it could open the page. Try again.",
  could_not_decide:
    "The part of Stunt Double that decides what to do isn’t answering. Try again later.",
  internal_error: "Something went wrong on our side, not on the page. Try again.",
};

/** What was seen before a visit broke still counts as evidence. If nothing was, there is no result. */
function whatNow({ reason }: End, steps: number): [CaseStatus, string | null] {
  if (reason === "cancelled") return ["cancelled", null];
  const broken = steps === 0 ? BROKEN[reason] : undefined;
  return broken ? ["failed", broken] : ["analysing", null];
}
