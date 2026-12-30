import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type {
  BetaContentBlockParam,
  BetaMessage,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";
import type { RunId } from "@stunt-double/shared";
import type { z } from "zod";
import type { Budget } from "./budget.ts";
import { type Usage, usageOf } from "./cost.ts";

/** Something the model is shown. Pictures are base64. */
export type Shown = { text: string } | { jpeg: string } | { png: string };

export interface Question<Schema extends z.ZodType> {
  /** What the call is for, such as `next_action`. Used in logs and cost reports. */
  purpose: string;
  /** Our instructions. Nothing from a web page ever goes here. */
  instructions: string;
  shown: Shown[];
  answer: Schema;
  effort?: Effort;
  maxTokens?: number;
  /** For small questions that are asked often. The small model goes first, with this effort. */
  smallFirst?: Effort;
}
type Effort = "low" | "medium" | "high";

export interface AskContext {
  budget: Budget;
  runId: RunId | null;
  signal?: AbortSignal;
}

export type CallOutcome = "answered" | "unusable" | "refused" | "failed";

export interface ModelCall extends Usage {
  runId: RunId | null;
  purpose: string;
  model: string;
  outcome: CallOutcome;
  ms: number;
}

/** The model declined to answer, and so did the one that stood in for it. */
export class ModelRefusedError extends Error {
  override name = "ModelRefusedError";
}
/** Two answers in a row did not fit the form that was asked for. */
export class UnusableAnswerError extends Error {
  override name = "UnusableAnswerError";
}
/** The model could not be reached, or would not accept the request. */
export class ModelUnavailableError extends Error {
  override name = "ModelUnavailableError";
}

export interface ModelClientOptions {
  model: string;
  /** Costs a fraction, and gets the questions that are marked for it. Left out, `model` gets all. */
  smallModel?: string;
  /** Called once for every request, whatever came of it. */
  onCall: (call: ModelCall) => void;
  /** Tests pass recorded replies here. */
  fetch?: typeof fetch;
  baseUrl?: string;
  apiKey?: string;
}

const NOTHING_USED: Usage = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  costUsd: 0,
};

/**
 * The one way this app talks to a model. Every question gets a typed answer or a typed error, and
 * its cost is counted against the run that asked.
 */
export class ModelClient {
  readonly #client: Anthropic;
  readonly #options: ModelClientOptions;

  constructor(options: ModelClientOptions) {
    this.#options = options;
    this.#client = new Anthropic({
      // The SDK waits and tries again after rate limits, overload and dropped connections.
      maxRetries: 3,
      timeout: 60_000,
      logLevel: "off",
      ...(options.fetch ? { fetch: options.fetch } : {}),
      ...(options.baseUrl ? { baseURL: options.baseUrl } : {}),
      ...(options.apiKey ? { apiKey: options.apiKey } : {}),
    });
  }

  async ask<Schema extends z.ZodType>(
    question: Question<Schema>,
    context: AskContext,
  ): Promise<z.infer<Schema>> {
    const { model, smallModel } = this.#options;
    const small = question.smallFirst && smallModel !== model ? smallModel : undefined;
    const first = small
      ? await this.#trySmall(small, question, context)
      : await this.#attempt(model, question, context, null);
    if ("answer" in first) return first.answer;
    const second = await this.#attempt(model, question, context, first.problem);
    if ("answer" in second) return second.answer;
    throw new UnusableAnswerError(`${question.purpose}: ${second.problem}`);
  }

  /** Whatever keeps the small model from answering, the large one is still there to be asked. */
  async #trySmall<Schema extends z.ZodType>(
    small: string,
    question: Question<Schema>,
    context: AskContext,
  ): Promise<{ answer: z.infer<Schema> } | { problem: string | null }> {
    try {
      const effort = question.smallFirst ?? "medium";
      return await this.#attempt(small, { ...question, effort }, context, null);
    } catch (error) {
      if (error instanceof ModelRefusedError || error instanceof ModelUnavailableError)
        return { problem: null };
      throw error;
    }
  }

  async #attempt<Schema extends z.ZodType>(
    model: string,
    question: Question<Schema>,
    { budget, runId, signal }: AskContext,
    previousProblem: string | null,
  ): Promise<{ answer: z.infer<Schema> } | { problem: string }> {
    const format = betaZodOutputFormat(question.answer);
    const maxTokens = budget.replyLimit(model, question.maxTokens ?? 4000);
    const started = performance.now();
    const finish = (usage: Usage, outcome: CallOutcome, servedBy = model) => {
      budget.add(usage);
      const ms = Math.round(performance.now() - started);
      this.#options.onCall({
        ...usage,
        runId,
        purpose: question.purpose,
        model: servedBy,
        outcome,
        ms,
      });
    };

    const content: BetaContentBlockParam[] = question.shown.map((item) =>
      "text" in item
        ? // A page that was cut short can end in half an emoji, and Claude takes no such request.
          { type: "text", text: item.text.toWellFormed() }
        : {
            type: "image",
            source:
              "jpeg" in item
                ? { type: "base64", media_type: "image/jpeg", data: item.jpeg }
                : { type: "base64", media_type: "image/png", data: item.png },
          },
    );
    if (previousProblem) {
      content.push({
        type: "text",
        text: `A previous answer could not be used: ${previousProblem} Answer again in the required form.`,
      });
    }

    let message: BetaMessage;
    try {
      message = await this.#client.beta.messages.create(
        {
          model,
          max_tokens: maxTokens,
          system: question.instructions,
          messages: [{ role: "user", content }],
          output_config: {
            effort: question.effort ?? "medium",
            format: { type: format.type, schema: format.schema },
          },
          // Scam pages can look like something the model should not help with. If it declines, the
          // API passes the same question to another Claude model within the same call. It doesn’t
          // do that for Haiku, so there `ask` does it.
          ...(model.includes("haiku")
            ? {}
            : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }),
        },
        signal ? { signal } : {},
      );
    } catch (error) {
      finish(NOTHING_USED, "failed");
      if (signal?.aborted) throw signal.reason;
      if (error instanceof Anthropic.APIError)
        throw new ModelUnavailableError(describe(error), { cause: error });
      throw error;
    }

    const usage = usageOf(message);
    if (message.stop_reason === "refusal") {
      finish(usage, "refused", message.model);
      throw new ModelRefusedError(question.purpose);
    }
    const read = readAnswer(message, question.answer);
    finish(usage, "answer" in read ? "answered" : "unusable", message.model);
    return read;
  }
}

function readAnswer<Schema extends z.ZodType>(
  message: BetaMessage,
  schema: Schema,
): { answer: z.infer<Schema> } | { problem: string } {
  if (message.stop_reason === "max_tokens") return { problem: "It was too long and got cut off." };
  if (message.stop_reason !== "end_turn") return { problem: "It did not match the required form." };
  const text = message.content.findLast((block) => block.type === "text")?.text;
  let value: unknown;
  try {
    value = JSON.parse(text ?? "");
  } catch {
    return { problem: "It was not valid JSON." };
  }
  const checked = schema.safeParse(value);
  if (checked.success) return { answer: checked.data };
  const issues = checked.error.issues.slice(0, 5);
  return { problem: issues.map((i) => `${i.path.join(".")}: ${i.message}.`).join(" ") };
}

/** What a linked Claude account answers when it cannot pay. Trying again does not help. */
const BILLING_PROBLEMS: Record<string, string> = {
  user_profile_not_billable: "The linked Claude account has no billing set up",
  user_profile_billing_not_authorized: "The Claude account is no longer linked",
  linked_organization_spend_limit_reached:
    "The linked Claude account is out of credit or has reached its spending cap",
  linked_organization_billing_unavailable: "The linked Claude account cannot be billed",
};

/** Says what went wrong without repeating the request, which may hold a person's message. */
function describe(error: Error & { status?: unknown }): string {
  if (error instanceof Anthropic.APIError && error.errorCode) {
    const known = BILLING_PROBLEMS[error.errorCode];
    if (known) return known;
  }
  if (error instanceof Anthropic.AuthenticationError) return "The Claude connection was refused";
  if (error instanceof Anthropic.RateLimitError) return "Claude is rate limiting requests";
  if (error instanceof Anthropic.APIConnectionError) return "Claude could not be reached";
  return `Claude returned an error (${typeof error.status === "number" ? error.status : "no status"})`;
}
