import type { Outcome, Signal } from "@stunt-double/shared";
import { z } from "zod";
import type { Decide } from "../../apps/server/src/agent/visit.ts";
import { checkLink } from "../../apps/server/src/links/check-link.ts";
import { signalsFrom } from "../../apps/server/src/signals/from-visit.ts";
import { hiding } from "../../apps/server/src/signals/hiding.ts";
import { newCaseId, newSignalId } from "../../apps/server/src/store/ids.ts";
import type { Case, Draft } from "../../apps/server/src/verdict/rules.ts";
import { type EvalCase, Label } from "./cases.ts";

/** How a verdict compares with the truth, the worst first. */
export const Mark = z.enum(["missed", "false_alarm", "not_sure", "right"]);
export type Mark = z.infer<typeof Mark>;

const WARNED = new Set<Outcome>(["scam", "very_suspicious"]);

export function markOf(label: Label, outcome: Outcome): Mark {
  if (WARNED.has(outcome)) return label === "harmless" ? "false_alarm" : "right";
  if (outcome === "could_not_tell") return label === "unclear" ? "right" : "not_sure";
  // Saying that nothing bad happened is only fine if there was nothing bad.
  return label === "harmless" ? "right" : "missed";
}

export interface Result {
  id: string;
  label: Label;
  mark: Mark;
  outcome: Outcome | null;
  headline: string;
  ms: number;
}

export interface Judging {
  judge: (facts: Case & { message: string | null }) => Promise<Draft>;
  /** Who makes the visits that are not saved. Simple habit, if left out. */
  decide?: () => Decide;
  atOnce: number;
  onResult?: (result: Result) => void;
}

/** Judges every case, a few at a time. A case that breaks counts as not sure. */
export async function judgeAll(cases: EvalCase[], options: Judging): Promise<Result[]> {
  const results: Result[] = [];
  const next = cases.entries();
  await Promise.all(
    Array.from({ length: options.atOnce }, async () => {
      for (const [n, one] of next) {
        const result = await judgeOne(one, options);
        results[n] = result;
        options.onResult?.(result);
      }
    }),
  );
  return results;
}

async function judgeOne(
  { id, label, url, message, visit }: EvalCase,
  { judge, decide }: Judging,
): Promise<Result> {
  const started = performance.now();
  const ms = () => Math.round(performance.now() - started);
  try {
    const seen = await visit(decide?.());
    const link = checkLink(url);
    const caseId = newCaseId();
    const signals: Signal[] = [...signalsFrom(seen), ...hiding(seen, link)].map((signal) => ({
      ...signal,
      id: newSignalId(),
      caseId,
    }));
    const official = link.decision === "refuse" || link.anyoneCanPost ? null : link.official;
    const { outcome, headline } = await judge({ visit: seen, signals, official, message });
    return { id, label, mark: markOf(label, outcome), outcome, headline, ms: ms() };
  } catch (error) {
    const headline = `It broke: ${String(error).slice(0, 200)}`;
    return { id, label, mark: "not_sure", outcome: null, headline, ms: ms() };
  }
}

/** What a run came to, kept in the repository so that the next one can be compared with it. */
export const Baseline = z.record(z.string(), Mark);
export type Baseline = z.infer<typeof Baseline>;
export const toBaseline = (results: Result[]): Baseline =>
  Object.fromEntries(results.map(({ id, mark }) => [id, mark]));

export interface Comparison {
  missed: Result[];
  /** Missed now, and not before. A single one is too many. */
  newlyMissed: string[];
  better: string[];
  worse: string[];
}

export function compareWith(before: Baseline, results: Result[]): Comparison {
  const missed = results.filter(({ mark }) => mark === "missed");
  const rank = (mark: Mark) => Mark.options.indexOf(mark);
  const changed = results.flatMap(({ id, mark }) => {
    const was = before[id];
    return was && was !== mark ? [{ id, better: rank(mark) > rank(was) }] : [];
  });
  return {
    missed,
    newlyMissed: missed.filter(({ id }) => before[id] !== "missed").map(({ id }) => id),
    better: changed.filter(({ better }) => better).map(({ id }) => id),
    worse: changed.filter(({ better }) => !better).map(({ id }) => id),
  };
}

const share = (part: number, all: number) =>
  all === 0 ? "none" : `${part} of ${all} (${Math.round((100 * part) / all)}%)`;

export function reportOf(
  results: Result[],
  { newlyMissed, better, worse }: Comparison,
  { costUsd, ms }: { costUsd: number; ms: number },
): string {
  const with_ = (mark: Mark) => results.filter((result) => result.mark === mark);
  const scams = results.filter(({ label }) => label === "scam").length;
  const harmless = results.filter(({ label }) => label === "harmless").length;
  const list = (title: string, found: Result[]) =>
    found.length === 0
      ? []
      : [
          title,
          ...found.map(
            ({ id, outcome, headline }) => `  ${id}: ${outcome ?? "no verdict"}. ${headline}`,
          ),
          "",
        ];
  return [
    ...list("MISSED SCAMS", with_("missed")),
    ...list("False alarms", with_("false_alarm")),
    ...list("Couldn't tell, but should have", with_("not_sure")),
    `Missed scams      ${share(with_("missed").length, scams)}`,
    `False alarms      ${share(with_("false_alarm").length, harmless)}`,
    `Couldn't tell     ${share(with_("not_sure").length, results.length)}`,
    `Right             ${share(with_("right").length, results.length)}`,
    `Cost              $${costUsd.toFixed(3)}, $${(costUsd / results.length).toFixed(4)} each`,
    `Time              ${(ms / 1000).toFixed(1)} s, ${Math.round(results.reduce((sum, result) => sum + result.ms, 0) / results.length)} ms each`,
    "",
    ...(better.length > 0 ? [`Better than before: ${better.join(", ")}`] : []),
    ...(worse.length > 0 ? [`Worse than before:  ${worse.join(", ")}`] : []),
    newlyMissed.length > 0
      ? `FAILED. Scams that were not missed before: ${newlyMissed.join(", ")}`
      : "Passed. No scam is missed that wasn't missed before.",
  ].join("\n");
}
