import { beforeEach, expect, test } from "vitest";
import { z } from "zod";
import { makePersona } from "../personas/persona.ts";
import { CaseStore } from "../store/case-store.ts";
import { openDatabase } from "../store/database.ts";
import { ModelCallStore } from "../store/model-calls.ts";
import { Budget, BudgetSpentError } from "./budget.ts";
import {
  type ModelCall,
  ModelClient,
  ModelRefusedError,
  ModelUnavailableError,
  UnusableAnswerError,
} from "./model-client.ts";

const calls: ModelCall[] = [];
let requests: { url: string; headers: Headers; body: Record<string, unknown> }[] = [];
beforeEach(() => {
  calls.length = 0;
  requests = [];
});

interface Reply {
  status?: number;
  body: unknown;
  headers?: Record<string, string>;
}
const usage = { input_tokens: 1000, output_tokens: 100, iterations: null };
const message = (text: string, changes: Record<string, unknown> = {}): Reply => ({
  body: {
    id: "msg_1",
    type: "message",
    role: "assistant",
    model: "claude-opus-5-6",
    content: [
      { type: "thinking", thinking: "", signature: "x" },
      { type: "text", text },
    ],
    stop_reason: "end_turn",
    usage,
    ...changes,
  },
});

/** The real SDK, answering from a script instead of the network. */
function clientWith(...replies: Reply[]) {
  return new ModelClient({
    model: "claude-opus-5-6",
    smallModel: "claude-haiku-5-5",
    apiKey: "sprites",
    baseUrl: "http://sprite.internal/v1/gateway/claude/conn_1",
    onCall: (call) => calls.push(call),
    fetch: (url, init) => {
      requests.push({
        url: url instanceof Request ? url.url : String(url),
        headers: new Headers(init?.headers),
        body: JSON.parse(init?.body as string) as Record<string, unknown>,
      });
      const reply = replies.shift();
      if (!reply) return Promise.reject(new Error("No more recorded replies"));
      return Promise.resolve(
        new Response(JSON.stringify(reply.body), {
          status: reply.status ?? 200,
          headers: { "content-type": "application/json", ...reply.headers },
        }),
      );
    },
  });
}

const question = {
  purpose: "next_action",
  instructions: "Decide what to do next.",
  shown: [{ text: "A page" }, { jpeg: "aGVsbG8=" }],
  answer: z.object({ note: z.string().max(20) }),
};
const context = (limit = 1) => ({ budget: new Budget(limit), runId: null });

test("asks through the connector and returns a typed answer", async () => {
  const answer = await clientWith(message('{"note":"Click pay"}')).ask(question, context());
  expect(answer).toEqual({ note: "Click pay" });
  const [request] = requests;
  expect(request?.url).toMatch(
    /^http:\/\/sprite\.internal\/v1\/gateway\/claude\/conn_1\/v1\/messages/,
  );
  expect(request?.headers.get("anthropic-beta")).toContain("server-side-fallback");
  expect(request?.body).toMatchObject({
    model: "claude-opus-5-6",
    system: question.instructions,
    fallbacks: "default",
    output_config: { effort: "medium", format: { type: "json_schema" } },
  });
  // These are rejected by the models we use.
  for (const key of ["temperature", "top_p", "thinking", "tool_choice"])
    expect(request?.body).not.toHaveProperty(key);
});

test("a page that was cut in the middle of an emoji can still be shown", async () => {
  const text = "You won \u{1F389}".slice(0, -1);
  expect(text.isWellFormed()).toBe(false);
  await clientWith(message('{"note":"ok"}')).ask({ ...question, shown: [{ text }] }, context());
  expect(requests[0]?.body).toMatchObject({
    messages: [{ content: [{ type: "text", text: "You won \uFFFD" }] }],
  });
});

test("an answer that does not fit gets one more try, told what was wrong", async () => {
  const client = clientWith(message(`{"note":"${"x".repeat(50)}"}`), message('{"note":"ok"}'));
  expect(await client.ask(question, context())).toEqual({ note: "ok" });
  expect(JSON.stringify(requests[1]?.body)).toContain("could not be used: note:");
  expect(calls.map((c) => c.outcome)).toEqual(["unusable", "answered"]);
});

test.each([
  ["cut off", message('{"note":"o', { stop_reason: "max_tokens" })],
  ["off the form", message("", { stop_reason: "schema_enforcement_failed", content: [] })],
  ["not JSON", message("Sure!")],
])("two answers that are %s end in a clear error, and both are paid for", async (_, bad) => {
  const { budget, runId } = context();
  await expect(clientWith(bad, bad).ask(question, { budget, runId })).rejects.toThrow(
    UnusableAnswerError,
  );
  expect(calls).toHaveLength(2);
  expect(budget.spentUsd).toBeCloseTo(2 * 0.006);
});

test("a refusal by every model is its own kind of ending", async () => {
  const refused = message("", { stop_reason: "refusal", content: [] });
  await expect(clientWith(refused).ask(question, context())).rejects.toThrow(ModelRefusedError);
  expect(calls[0]?.outcome).toBe("refused");
});

test("a rescued refusal is charged for both models", async () => {
  const part = { cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 100 };
  const rescued = message('{"note":"ok"}', {
    model: "claude-opus-4-8",
    usage: {
      ...usage,
      iterations: [
        { ...part, type: "message", model: "claude-opus-5-6", input_tokens: 1000 },
        { ...part, type: "fallback_message", model: "claude-opus-4-8", input_tokens: 1000 },
      ],
    },
  });
  await clientWith(rescued).ask(question, context());
  expect(calls[0]?.costUsd).toBeCloseTo(0.006 + 0.0075);
  expect(calls[0]?.model).toBe("claude-opus-4-8");
});

const step = { ...question, effort: "low", smallFirst: "medium" } as const;
const asked = () => requests.map(({ body }) => body["model"]);
const byHaiku = { model: "claude-haiku-5-5" };

test("a small question goes to the small model, at a fraction of the cost", async () => {
  const client = clientWith(message('{"note":"ok"}', byHaiku));
  const { budget, runId } = context();
  expect(await client.ask(step, { budget, runId })).toEqual({ note: "ok" });
  expect(asked()).toEqual(["claude-haiku-5-5"]);
  expect(requests[0]?.body).toMatchObject({ output_config: { effort: "medium" } });
  // The API has no stand-in for this one, and a list of them would be an error.
  expect(requests[0]?.body).not.toHaveProperty("fallbacks");
  expect(requests[0]?.headers.get("anthropic-beta")).toBeNull();
  expect(calls).toMatchObject([{ model: "claude-haiku-5-5", outcome: "answered" }]);
  expect(budget.spentUsd).toBeCloseTo(0.00015, 8);
});

test.each([
  ["declines", message("", { ...byHaiku, stop_reason: "refusal", content: [] })],
  ["gives an answer that can’t be used", message("Sure!", byHaiku)],
  [
    "isn’t there",
    { status: 404, body: { type: "error", error: { type: "not_found_error", message: "?" } } },
  ],
])("the large model steps in when the small one %s", async (_, trouble) => {
  const client = clientWith(trouble, message('{"note":"ok"}'));
  expect(await client.ask(step, context())).toEqual({ note: "ok" });
  expect(asked()).toEqual(["claude-haiku-5-5", "claude-opus-5-6"]);
  expect(requests[1]?.body).toMatchObject({
    fallbacks: "default",
    output_config: { effort: "low" },
  });
});

test("a very long prompt costs more, also with the small model", async () => {
  const long = { ...usage, input_tokens: 200_000, output_tokens: 1000 };
  const { budget, runId } = context();
  await clientWith(message('{"note":"ok"}', { ...byHaiku, usage: long })).ask(step, {
    budget,
    runId,
  });
  expect(budget.spentUsd).toBeCloseTo(0.1025);
});

test("a rate limit is waited out", async () => {
  const limited: Reply = {
    status: 429,
    headers: { "retry-after-ms": "5" },
    body: { type: "error", error: { type: "rate_limit_error", message: "slow down" } },
  };
  expect(await clientWith(limited, message('{"note":"ok"}')).ask(question, context())).toEqual({
    note: "ok",
  });
});

test("a refused connection is reported without repeating what was asked", async () => {
  const denied: Reply = {
    status: 401,
    body: { type: "error", error: { type: "authentication_error", message: "A page" } },
  };
  const error = await clientWith(denied)
    .ask(question, context())
    .catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ModelUnavailableError);
  expect((error as Error).message).toBe("The Claude connection was refused");
});

test.each([
  [403, "user_profile_not_billable", "The linked Claude account has no billing set up"],
  [402, "linked_organization_spend_limit_reached", "out of credit or has reached its spending cap"],
])("a linked account that cannot pay is named: %i %s", async (status, error_code, says) => {
  const refused: Reply = {
    status,
    body: {
      type: "error",
      error: { type: "billing_error", message: "…", details: { error_code } },
    },
  };
  await expect(clientWith(refused).ask(question, context())).rejects.toThrow(says);
});

test("a spent budget stops the next question before it is sent", async () => {
  // Enough for the first reply. After it, only a uselessly short one could be paid for.
  const shared = context(0.025);
  const client = clientWith(message('{"note":"ok"}'), message('{"note":"never"}'));
  await client.ask(question, shared);
  expect(requests[0]?.body["max_tokens"]).toBe(1250);
  await expect(client.ask(question, shared)).rejects.toThrow(BudgetSpentError);
  expect(requests).toHaveLength(1);
});

test("stopping a run stops the question", async () => {
  const stop = new AbortController();
  stop.abort(new Error("Cancelled by the person who asked"));
  await expect(
    clientWith(message("{}")).ask(question, { ...context(), signal: stop.signal }),
  ).rejects.toThrow("Cancelled by the person who asked");
});

test("spending is saved for each run and survives deleting the case", () => {
  const db = openDatabase(":memory:");
  const cases = new CaseStore(db);
  const spending = new ModelCallStore(db, () => 500);
  const { id } = cases.createCase({ url: "https://parcel.example" });
  const persona = makePersona({ country: "GB", emailDomain: "example.com" });
  const run = cases.startRun(id, { name: "double-1", templateVersion: "v1", persona });
  const call: ModelCall = {
    runId: run.id,
    purpose: "next_action",
    model: "claude-opus-5-6",
    outcome: "answered",
    ms: 900,
    inputTokens: 1000,
    outputTokens: 100,
    cacheReadTokens: 50,
    cacheWriteTokens: 0,
    costUsd: 0.006,
  };
  spending.add(call);
  spending.add({ ...call, runId: null });
  expect(spending.forRun(run.id)).toEqual({
    calls: 1,
    inputTokens: 1050,
    outputTokens: 100,
    costUsd: 0.006,
  });
  cases.deleteCase(id);
  expect(spending.since(500).calls).toBe(2);
  expect(spending.since(501).calls).toBe(0);
  db.close();
});
