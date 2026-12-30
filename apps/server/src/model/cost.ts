import type { BetaMessage } from "@anthropic-ai/sdk/resources/beta/messages/messages";

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costUsd: number;
}

// US dollars per million tokens, from Anthropic's price list, December 2026.
interface Price {
  input: number;
  output: number;
  cacheRead: number;
}
const HAIKU: Price = { input: 0.1, output: 0.5, cacheRead: 0.01 };
/** What Haiku costs when it is shown more than `LONG_PROMPT` tokens at once. */
const HAIKU_LONG: Price = { input: 0.5, output: 2.5, cacheRead: 0.05 };
const LONG_PROMPT = 100_000;
const OPUS: Price = { input: 4, output: 20, cacheRead: 0.2 };
const OLDER_OPUS: Price = { input: 5, output: 25, cacheRead: 0.5 };
const SONNET: Price = { input: 2, output: 10, cacheRead: 0.1 };
const PRICES: Record<string, Price> = {
  "claude-opus-5-6": OPUS,
  "claude-opus-5-5": OPUS,
  "claude-opus-5": OLDER_OPUS,
  "claude-opus-4-8": OLDER_OPUS,
  "claude-sonnet-5-6": SONNET,
  "claude-sonnet-5-5": SONNET,
  "claude-haiku-5-5": HAIKU,
};
const CACHE_WRITE_MULTIPLIER = 1.25;

/** A model we have no price for is charged at the dearest rate we know, so budgets stay safe. */
export function priceOf(model: string, promptTokens = 0): Price {
  const price = PRICES[model] ?? OLDER_OPUS;
  return price === HAIKU && promptTokens > LONG_PROMPT ? HAIKU_LONG : price;
}

/** Adds up every attempt a reply was made of. A refused try that a second model rescued bills twice. */
export function usageOf(message: Pick<BetaMessage, "usage" | "model">): Usage {
  const { usage, model } = message;
  const attempts = usage.iterations?.length ? usage.iterations : [{ ...usage, model }];
  const total: Usage = {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    costUsd: 0,
  };
  for (const attempt of attempts) {
    const cacheRead = attempt.cache_read_input_tokens ?? 0;
    const cacheWrite = attempt.cache_creation_input_tokens ?? 0;
    const price = priceOf(
      ("model" in attempt ? attempt.model : null) ?? model,
      attempt.input_tokens + cacheRead + cacheWrite,
    );
    total.inputTokens += attempt.input_tokens;
    total.outputTokens += attempt.output_tokens;
    total.cacheReadTokens += cacheRead;
    total.cacheWriteTokens += cacheWrite;
    total.costUsd +=
      (attempt.input_tokens * price.input +
        cacheWrite * price.input * CACHE_WRITE_MULTIPLIER +
        cacheRead * price.cacheRead +
        attempt.output_tokens * price.output) /
      1e6;
  }
  return total;
}
