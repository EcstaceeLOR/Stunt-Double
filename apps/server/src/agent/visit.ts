import type {
  Observation,
  Persona,
  RequestedItem,
  Step,
  StopReason,
  VisitRequest,
} from "@stunt-double/shared";
import { BudgetSpentError } from "../model/budget.ts";
import {
  ModelRefusedError,
  ModelUnavailableError,
  UnusableAnswerError,
} from "../model/model-client.ts";
import type { Decision } from "./decision.ts";
import { type ApprovedAction, RulesOfEngagement } from "./rules.ts";

/** The browser on a throwaway computer. It takes nothing but approved actions. */
export interface Double {
  visit(request: VisitRequest): Promise<Observation>;
  act(action: ApprovedAction): Promise<Observation>;
}

/** The Double stopped answering, so nothing more can be learned from it. */
export class DoubleLostError extends Error {
  override name = "DoubleLostError";
}

export interface PastStep {
  note: string;
  action: string;
  /** What came of it: refused by a rule, did not work, or nothing to report. */
  trouble: string | null;
}

export interface Look {
  page: Observation;
  past: PastStep[];
  stepsLeft: number;
}
export type Decide = (look: Look, signal: AbortSignal) => Promise<Decision>;

export type VisitStep = Omit<Step, "id" | "index" | "runId">;

export interface VisitOptions {
  double: Double;
  decide: Decide;
  persona: Persona;
  request: VisitRequest;
  limits: { steps: number; seconds: number };
  /** Called with every page as soon as it has been seen. */
  onPage?: (page: Observation) => void;
  /** Called once for each step, with the page it was decided on. */
  onStep: (step: VisitStep, page: Observation) => void;
  /** The person who asked can stop the visit at any time. */
  cancelled?: AbortSignal;
}

export interface VisitEnd {
  reason: StopReason;
  /** The last page seen, which no step describes. */
  lastPage: Observation | null;
  /** Set when the visit ended because something broke. */
  error: Error | null;
}

/** The same move on the same screen this many times means nothing is changing. */
const SAME_MOVE = 3;
/** This many steps without a new screen means the page is going round in circles. */
const STEPS_WITHOUT_NEWS = 8;

/**
 * Sends a Double through a page the way a trusting visitor would go: look, choose one thing, do
 * it, look again. Always ends with a reason, whatever the page, the model or the Double does.
 */
export async function runVisit(options: VisitOptions): Promise<VisitEnd> {
  const { double, decide, persona, request, limits, onStep } = options;
  const timeUp = AbortSignal.timeout(limits.seconds * 1000);
  const cancelled = options.cancelled ?? new AbortController().signal;
  const stop = AbortSignal.any([timeUp, cancelled]);

  const rules = new RulesOfEngagement(persona);
  const screens = new Screens();
  const past: PastStep[] = [];
  let page: Observation | null = null;
  const end = (reason: StopReason, error: Error | null = null): VisitEnd => ({
    reason,
    lastPage: page,
    error,
  });

  try {
    page = await unless(stop, double.visit(request));
    options.onPage?.(page);
    if (page.problem !== null && page.elements.length === 0 && page.text.trim() === "")
      return end("site_unreachable");

    for (let taken = 0; taken < limits.steps; taken++) {
      const seen: Observation = page;
      const decision = await unless(
        stop,
        decide({ page: seen, past, stepsLeft: limits.steps - taken }, stop),
      );
      const { next } = decision;
      const target =
        "ref" in next ? seen.elements.find((element) => element.ref === next.ref) : undefined;
      const save = (
        note: string,
        handedOver: RequestedItem[],
        blockedBy: string | null,
        typed: string | null = null,
      ) =>
        onStep(
          {
            at: seen.at,
            note,
            action: next.do,
            pageUrl: seen.url,
            pageTitle: seen.title,
            requested: [...new Set(decision.asks_for)],
            speaksToAi: decision.speaks_to_ai,
            handedOver,
            blockedBy,
            target: target ? { label: target.label, box: target.box, typed } : null,
          },
          seen,
        );

      if (next.do === "finish") {
        save(decision.note, [], null);
        return end(next.because);
      }

      const looped = screens.isLoop(seen, JSON.stringify(next));
      const ruling = rules.check(next, seen);
      if (!ruling.allowed) {
        save(ruling.why, [], ruling.rule);
        past.push({ note: decision.note, action: describe(next), trouble: ruling.why });
        if (ruling.ends) return end(ruling.ends);
        if (looped) return end("page_looped");
        continue;
      }
      if (looped) {
        save(decision.note, [], null);
        return end("page_looped");
      }

      let failed = true;
      try {
        page = await unless(stop, double.act(ruling.action));
        options.onPage?.(page);
        failed = page.problem !== null;
      } finally {
        // Saved even when the Double is lost half way, so the replay shows what it was doing.
        const { action, handsOver } = ruling;
        const typed =
          action.do === "type" ? action.text : action.do === "select" ? action.option : null;
        save(decision.note, handsOver && !failed ? [handsOver] : [], null, failed ? null : typed);
      }
      past.push({ note: decision.note, action: describe(next), trouble: page.problem });
    }
    return end("step_limit");
  } catch (error) {
    if (cancelled.aborted) return end("cancelled");
    if (timeUp.aborted) return end("time_limit");
    if (error instanceof BudgetSpentError) return end("budget_limit");
    const problem = error instanceof Error ? error : new Error(String(error));
    if (problem instanceof DoubleLostError) return end("double_lost", problem);
    if (
      problem instanceof ModelRefusedError ||
      problem instanceof UnusableAnswerError ||
      problem instanceof ModelUnavailableError
    )
      return end("could_not_decide", problem);
    return end("internal_error", problem);
  }
}

/** Remembers what each screen looked like, so going in circles is noticed early. */
class Screens {
  readonly #moves = new Map<string, number>();
  readonly #seen = new Set<string>();
  #sinceNews = 0;

  isLoop(page: Observation, move: string): boolean {
    const screen = JSON.stringify([
      page.url.split("#")[0],
      // Countdowns and "3 people are viewing this" change without anything having happened.
      page.text.replace(/\d+/g, "0"),
      page.elements.map((e) => [
        e.role,
        e.label.replace(/\d+/g, "0"),
        e.filled,
        e.disabled,
        e.onScreen,
      ]),
    ]);
    this.#sinceNews = this.#seen.has(screen) ? this.#sinceNews + 1 : 0;
    this.#seen.add(screen);
    const key = `${screen} ${move}`;
    const times = (this.#moves.get(key) ?? 0) + 1;
    this.#moves.set(key, times);
    return times >= SAME_MOVE || this.#sinceNews >= STEPS_WITHOUT_NEWS;
  }
}

function describe(next: Exclude<Decision["next"], { do: "finish" }>): string {
  switch (next.do) {
    case "click":
      return `click ${next.ref}`;
    case "fill":
      return `fill ${next.ref} with ${next.detail}`;
    case "choose":
      return `choose “${next.option}” in ${next.ref}`;
    case "scroll":
      return `scroll ${next.direction}`;
    default:
      return next.do;
  }
}

/** Waits for the work, but gives up the moment the visit has to stop. */
async function unless<T>(stop: AbortSignal, work: Promise<T>): Promise<T> {
  stop.throwIfAborted();
  let giveUp: (() => void) | undefined;
  const stopped = new Promise<never>((_, reject) => {
    giveUp = () => {
      reject(stop.reason instanceof Error ? stop.reason : new Error("The visit was stopped"));
    };
    stop.addEventListener("abort", giveUp, { once: true });
  });
  try {
    return await Promise.race([work, stopped]);
  } finally {
    if (giveUp) stop.removeEventListener("abort", giveUp);
  }
}
