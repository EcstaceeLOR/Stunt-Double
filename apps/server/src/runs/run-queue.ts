import { type CaseId, isFinal } from "@stunt-double/shared";
import type { Log } from "../log.ts";
import type { CaseStore } from "../store/case-store.ts";

export interface RunQueueOptions {
  store: CaseStore;
  /** Takes a waiting case all the way to its Double being gone. */
  run: (id: CaseId, cancelled: AbortSignal) => Promise<void>;
  /** How many Doubles there may be at once. */
  atOnce: number;
  changed: (id: CaseId) => void;
  /** While this says yes, waiting cases keep waiting. */
  hold?: () => boolean;
  /** Told how many visits are going on, each time that changes. */
  onActive?: (count: number) => void;
  log: Log;
}

/** Waiting cases live in the database, so a restart does not lose anyone's place. */
export class RunQueue {
  readonly #options: RunQueueOptions;
  readonly #active = new Map<CaseId, AbortController>();

  constructor(options: RunQueueOptions) {
    this.#options = options;
  }

  /** Starts as many waiting cases as there is room for, oldest first. */
  start(): void {
    const { store, atOnce, changed, hold, onActive } = this.#options;
    const waiting = store.casesByStatus("queued").filter(({ id }) => !this.#active.has(id));
    const room = hold?.() ? 0 : Math.max(0, atOnce - this.#active.size);
    const next = waiting.splice(0, room);
    for (const { id } of next) {
      const abort = new AbortController();
      this.#active.set(id, abort);
      void this.#see(id, abort.signal);
    }
    if (next.length > 0) onActive?.(this.#active.size);
    // Everyone still waiting has moved up.
    for (const { id } of waiting) changed(id);
  }

  /** How many visits have to end before this one starts, or null if it is not waiting. */
  ahead(id: CaseId): number | null {
    const waiting = this.#options.store.casesByStatus("queued");
    const place = waiting.findIndex((one) => one.id === id);
    if (place === -1) return null;
    return Math.max(0, place + 1 + this.#active.size - this.#options.atOnce);
  }

  /** How many visits are going on. */
  get active(): number {
    return this.#active.size;
  }

  readonly isActive = (id: CaseId): boolean => this.#active.has(id);

  /** Stops a case wherever it is. If it has a Double, the case ends once that is destroyed. */
  cancel(id: CaseId): void {
    const { store, changed } = this.#options;
    const active = this.#active.get(id);
    if (active) {
      active.abort(new Error("The visit was cancelled"));
      return;
    }
    if (isFinal(store.getCase(id).status)) return;
    store.moveCase(id, "cancelled");
    changed(id);
    this.start();
  }

  async #see(id: CaseId, cancelled: AbortSignal): Promise<void> {
    const { store, run, changed, onActive, log } = this.#options;
    try {
      await run(id, cancelled);
    } catch (error) {
      log.error(`${id} could not be run: ${String(error)}`);
      if (!isFinal(store.getCase(id).status))
        store.moveCase(id, "failed", "Something went wrong on our side, not on the page.");
      changed(id);
    } finally {
      this.#active.delete(id);
      onActive?.(this.#active.size);
      this.start();
    }
  }
}
