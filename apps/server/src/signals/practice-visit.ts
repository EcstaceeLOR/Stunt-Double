/** Test helper: a recorded visit to a practice site, without a browser or a model. */
import { RANGE_SITES } from "@stunt-double/range";
import { simpleVisitor } from "../agent/habits.ts";
import { PaperDouble } from "../agent/training.ts";
import { runVisit } from "../agent/visit.ts";
import { makePersona } from "../personas/persona.ts";
import { newRunId, newStepId } from "../store/ids.ts";
import type { VisitRecord } from "./visit-record.ts";

const persona = makePersona({ country: "GB", emailDomain: "example.com" });

/** Walks a practice site and records it the way a real run would. */
export async function record(id: string, { hidden = false } = {}): Promise<VisitRecord> {
  const site = RANGE_SITES.find((one) => one.id === id);
  if (!site) throw new Error(`No practice site called ${id}`);
  const visit: VisitRecord = { reason: null, persona, steps: [], pages: [], events: [] };
  const runId = newRunId();
  const end = await runVisit({
    double: new PaperDouble(site, { hidden }),
    decide: simpleVisitor(),
    persona,
    request: { url: `https://${id}.example/`, device: "phone", locale: "en-GB", timezone: "UTC" },
    limits: { steps: 25, seconds: 20 },
    onPage: ({ at, url, title, text, events }) => {
      visit.pages.push({ at, url, title, text });
      visit.events.push(...events);
    },
    onStep: (step) =>
      visit.steps.push({ ...step, id: newStepId(), runId, index: visit.steps.length }),
  });
  return { ...visit, reason: end.reason };
}
