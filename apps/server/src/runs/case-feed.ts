import { EventEmitter } from "node:events";
import type { CaseId } from "@stunt-double/shared";

/** Tells open pages that a case has something new to show. It says which one, never what. */
export class CaseFeed {
  readonly #emitter = new EventEmitter().setMaxListeners(0);

  readonly changed = (id: CaseId): void => {
    this.#emitter.emit(id);
  };

  /** Returns the function that stops watching. */
  watch(id: CaseId, listener: () => void): () => void {
    this.#emitter.on(id, listener);
    return () => {
      this.#emitter.off(id, listener);
    };
  }
}
