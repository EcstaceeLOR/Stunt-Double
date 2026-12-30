import { existsSync, rmSync, writeFileSync } from "node:fs";
import type { Alert, CaseId, Overview } from "@stunt-double/shared";
import type { LastBackup } from "../backup/last.ts";
import type { Log } from "../log.ts";
import type { RunQueue } from "../runs/run-queue.ts";
import type { CaseStore } from "../store/case-store.ts";
import type { ModelCallStore } from "../store/model-calls.ts";
import { whatIsWrong } from "./alerts.ts";
import { reportOn } from "./report.ts";

export interface WatchOptions {
  store: CaseStore;
  modelCalls: ModelCallStore;
  queue: Pick<RunQueue, "active">;
  atOnce: number;
  dailyBudgetUsd: number;
  /** While this file exists, no visit starts. */
  pauseFile: string;
  release: string;
  /** When Home may no longer make Doubles, if that is known. */
  passesEndAt?: () => Promise<number | null>;
  /** How the last nightly backup went, or null if there are none. */
  lastBackup?: () => LastBackup | null;
  /** Tells whoever runs the server, somewhere they will see it. */
  tell?: (text: string) => Promise<void>;
  log: Log;
}

const DAY = 24 * 60 * 60_000;
const SHOWN = 40;

/** Keeps an eye on how things are going, and says so once when something goes wrong. */
export class Watch {
  readonly #options: WatchOptions;
  readonly #startedAt = Date.now();
  readonly #alerts = new Map<Alert["kind"], Alert>();
  #seen = new Set<string>();
  #leftOver = 0;
  #passesEndAt: number | null = null;

  constructor(options: WatchOptions) {
    this.#options = options;
  }

  /** Written to the log when a case is over: enough to explain a visit that went wrong. */
  caseOver(id: CaseId): void {
    const { store, log } = this.#options;
    for (const run of store.runs(id)) {
      const { startedAt, failed, costUsd, ...facts } = reportOn(run, this.#options);
      const write = failed ? log.error : log.info;
      const started = new Date(startedAt).toISOString();
      write("Visit over", { ...facts, costUsd: costUsd.toFixed(4), started });
    }
    this.check();
  }

  /** After a sweep, with the names of the Doubles that are still there. Once can be bad luck. */
  async swept(names: string[]): Promise<void> {
    this.#leftOver = names.filter((name) => this.#seen.has(name)).length;
    this.#seen = new Set(names);
    this.#passesEndAt = (await this.#options.passesEndAt?.().catch(() => null)) ?? null;
    this.check();
  }

  check(): void {
    const { tell, log } = this.#options;
    const wrong = whatIsWrong(this.#facts());
    for (const kind of this.#alerts.keys())
      if (!wrong.some((one) => one.kind === kind)) this.#alerts.delete(kind);
    for (const { kind, text } of wrong) {
      const known = this.#alerts.get(kind);
      this.#alerts.set(kind, { kind, text, since: known?.since ?? Date.now() });
      if (known) continue;
      log.error(`Needs attention: ${text}`, { alert: kind });
      tell?.(text).catch((error: unknown) => {
        log.warn(`The alert could not be sent: ${String(error)}`);
      });
    }
  }

  pause(paused: boolean): void {
    const { pauseFile, log } = this.#options;
    if (paused) writeFileSync(pauseFile, "");
    else rmSync(pauseFile, { force: true });
    log.warn(paused ? "The owner paused all visits" : "The owner let visits start again");
  }

  overview(): Overview {
    const { store, queue, atOnce, dailyBudgetUsd, pauseFile, release } = this.#options;
    this.check();
    const { runs, spentUsd } = this.#facts();
    const today = store
      .runsSince(Date.now() - DAY)
      .map((run) => reportOn(run, this.#options))
      .filter(({ ended }) => ended !== null && ended !== "cancelled");
    return {
      release,
      startedAt: this.#startedAt,
      paused: existsSync(pauseFile),
      alerts: [...this.#alerts.values()],
      waiting: store.casesByStatus("queued").length,
      active: queue.active,
      atOnce,
      day: {
        visits: today.length,
        practice: today.filter(({ practice }) => practice).length,
        failed: today.filter(({ failed }) => failed).length,
        spentUsd,
        capUsd: dailyBudgetUsd,
      },
      runs,
    };
  }

  #facts() {
    const { store, modelCalls, dailyBudgetUsd } = this.#options;
    const now = Date.now();
    return {
      runs: store.lastRuns(SHOWN).map((run) => reportOn(run, this.#options)),
      leftOver: this.#leftOver,
      spentUsd: modelCalls.since(now - DAY).costUsd,
      capUsd: dailyBudgetUsd,
      lastCalls: modelCalls.lastOutcomes(5),
      lastBackup: this.#options.lastBackup?.() ?? null,
      passesEndAt: this.#passesEndAt,
      now,
    };
  }
}
