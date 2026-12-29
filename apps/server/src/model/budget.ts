import { priceOf, type Usage } from "./cost.ts";

export class BudgetSpentError extends Error {
  override name = "BudgetSpentError";
}

/** Below this, a reply would probably be cut off, which wastes what is left. */
const SMALLEST_USEFUL_REPLY = 1000;

/** What one run may spend. Shared by every question asked during it. */
export class Budget {
  readonly #limitUsd: number;
  #spentUsd = 0;

  constructor(limitUsd: number) {
    this.#limitUsd = limitUsd;
  }

  get spentUsd(): number {
    return this.#spentUsd;
  }

  /** The longest reply that can still be paid for. Throws when there is not enough for a useful one. */
  replyLimit(model: string, wanted: number): number {
    const left = this.#limitUsd - this.#spentUsd;
    const affordable = Math.floor((left / priceOf(model).output) * 1e6);
    if (affordable < Math.min(SMALLEST_USEFUL_REPLY, wanted))
      throw new BudgetSpentError("This run has used its model budget");
    return Math.min(wanted, affordable);
  }

  add(usage: Usage): void {
    this.#spentUsd += usage.costUsd;
  }
}
