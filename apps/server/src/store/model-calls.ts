import type { DatabaseSync } from "node:sqlite";
import type { RunId } from "@stunt-double/shared";
import type { CallOutcome, ModelCall } from "../model/model-client.ts";

export interface Spend {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

/** Every model call and what it cost. Kept after a case is deleted, with nothing that identifies it. */
export class ModelCallStore {
  readonly #db: DatabaseSync;
  readonly #now: () => number;

  constructor(db: DatabaseSync, now: () => number = Date.now) {
    this.#db = db;
    this.#now = now;
  }

  add(call: ModelCall): void {
    this.#db
      .prepare(
        "INSERT INTO model_calls (run_id, purpose, model, outcome, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_usd, ms, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        call.runId,
        call.purpose,
        call.model,
        call.outcome,
        call.inputTokens,
        call.outputTokens,
        call.cacheReadTokens,
        call.cacheWriteTokens,
        call.costUsd,
        call.ms,
        this.#now(),
      );
  }

  forRun(runId: RunId): Spend {
    return this.#total("run_id = ?", runId);
  }

  since(time: number): Spend {
    return this.#total("at >= ?", time);
  }

  /** How the last questions went, the newest first. */
  lastOutcomes(count: number): CallOutcome[] {
    return this.#db
      .prepare("SELECT outcome FROM model_calls ORDER BY rowid DESC LIMIT ?")
      .all(count)
      .map((row) => row["outcome"] as CallOutcome);
  }

  #total(where: string, value: string | number): Spend {
    const row = this.#db
      .prepare(
        `SELECT count(*) AS calls, coalesce(sum(input_tokens + cache_read_tokens + cache_write_tokens), 0) AS input, coalesce(sum(output_tokens), 0) AS output, coalesce(sum(cost_usd), 0) AS cost FROM model_calls WHERE ${where}`,
      )
      .get(value);
    return {
      calls: Number(row?.["calls"]),
      inputTokens: Number(row?.["input"]),
      outputTokens: Number(row?.["output"]),
      costUsd: Number(row?.["cost"]),
    };
  }
}
