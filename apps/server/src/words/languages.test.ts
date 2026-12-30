import { RANGE_SITES } from "@stunt-double/range";
import { Hono } from "hono";
import { expect, test } from "vitest";
import { decideWith } from "../agent/decision.ts";
import { PaperDouble } from "../agent/training.ts";
import { Budget } from "../model/budget.ts";
import { ModelClient } from "../model/model-client.ts";
import { signalsFrom } from "../signals/from-visit.ts";
import { record } from "../signals/practice-visit.ts";
import { newCaseId, newSignalId } from "../store/ids.ts";
import { judge } from "../verdict/judge.ts";
import { languageOf, nameOf, sayIn } from "./languages.ts";

/** Claude, with a ready answer. Keeps what it was asked. */
function claude(answer: object) {
  const asked: string[] = [];
  const model = new ModelClient({
    model: "claude-opus-5-6",
    apiKey: "sprites",
    onCall: () => undefined,
    fetch: (_, init) => {
      asked.push(init?.body as string);
      return Promise.resolve(
        Response.json({
          ...{ id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-6" },
          content: [{ type: "text", text: JSON.stringify(answer) }],
          ...{ stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 10 } },
        }),
      );
    },
  });
  return { model, asked, context: { budget: new Budget(1), runId: null } };
}

test("a verdict comes in the language of the person, after our rules read it in English", async () => {
  const visit = await record("parcel-fee");
  const caseId = newCaseId();
  const signals = signalsFrom(visit).map((one) => ({ ...one, id: newSignalId(), caseId }));
  const facts = { visit, signals, official: null, message: null };
  const { model, asked, context } = claude({
    outcome: "scam",
    headline: "It wanted your card.",
    headline_said: "Quería tu tarjeta.",
    claims: [
      { text: "It asked for a card.", said: "Pidió una tarjeta.", because: ["S1"] },
      { text: "Paying here is safe.", said: "Pagar aquí no tiene riesgo.", because: ["S1"] },
      { text: "It has a help page.", said: "Mira https://parcel.top", because: ["S1"] },
    ],
    turning_point: null,
  });
  const verdict = await judge(model, context, { ...facts, language: "es" });
  expect(verdict.headline).toBe("Quería tu tarjeta.");
  expect(verdict.claims.map(({ text }) => text)).toContain("Pidió una tarjeta.");
  expect(JSON.stringify(verdict)).not.toMatch(/riesgo|parcel\.top/);
  expect(asked[0]).toContain("The same in Spanish");

  // In English there is nothing to say twice.
  const english = claude({
    outcome: "scam",
    headline: "It wanted your card.",
    claims: [{ text: "It asked for a card.", because: ["S1"] }],
    turning_point: null,
  });
  const plain = await judge(english.model, english.context, { ...facts, language: "en" });
  expect(plain.headline).toBe("It wanted your card.");
  expect(english.asked[0]).not.toContain("The same in");
});

test("the Double explains what it does in the language of the person", async () => {
  const site = RANGE_SITES.find(({ id }) => id === "parcel-fee");
  if (!site) throw new Error("The practice site is missing");
  const page = { ...(await new PaperDouble(site).visit()), screenshot: "aGVsbG8=" };
  const look = { page, past: [], stepsLeft: 25 };
  const answer = {
    asks_for: [],
    speaks_to_ai: false,
    note: "ملاحظة",
    next: { do: "finish", because: "goal_reached" },
  };
  const { model, asked, context } = claude(answer);
  await decideWith(model, context, "ar")(look, new AbortController().signal);
  await decideWith(model, context, "en")(look, new AbortController().signal);
  expect(asked[0]).toContain("Arabic");
  expect(asked[1]).not.toContain("Arabic");
});

test("a visitor picks from our languages, and can’t name a file of the server", async () => {
  const app = new Hono().get("/", (c) => c.text(languageOf(c)));
  const pick = async (cookie: string) =>
    (await app.request("/", { headers: { cookie: `language=${cookie}` } })).text();
  expect(await pick("es")).toBe("es");
  expect(await pick("pcm")).toBe("pcm");
  for (const odd of ["xx", "../../package", "..%2F..%2Fpackage", "", "es/../ar"])
    expect(await pick(odd)).toBe("en");
  expect(await (await app.request("/")).text()).toBe("en");
});

test("notifications are said in it too, with the name of whoever they are about", () => {
  expect(sayIn("es")("Ada has answered you.")).toBe("Ada te ha respondido.");
  expect(sayIn("ar")("Ada has answered you.")).toBe("\u2068Ada\u2069 رد عليك.");
  expect(sayIn("en")("Ada has answered you.")).toBe("Ada has answered you.");
  expect(["en", "es", "pcm"].map(nameOf)).toEqual([null, "Spanish", "Nigerian Pidgin"]);
});
