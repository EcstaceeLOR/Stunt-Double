/** Test helper: a recorded visit to a practice site, without a browser or a model. */
import { RANGE_SITES, type RangeSite } from "@stunt-double/range";
import { simpleVisitor } from "../agent/habits.ts";
import { PaperDouble, type PaperOptions } from "../agent/training.ts";
import { type Decide, runVisit } from "../agent/visit.ts";
import { makePersona } from "../personas/persona.ts";
import { newRunId, newStepId } from "../store/ids.ts";
import type { VisitRecord } from "./visit-record.ts";

const persona = makePersona({ country: "GB", emailDomain: "example.com" });

/** Walks a practice site and records it the way a real run would. */
export async function record(id: string, options: PaperOptions = {}): Promise<VisitRecord> {
  const site = RANGE_SITES.find((one) => one.id === id);
  if (!site) throw new Error(`No practice site called ${id}`);
  return walk(site, options);
}

/** The same for any site that is described on paper. `decide` is simple habit, if left out. */
export async function walk(
  site: RangeSite,
  { decide = simpleVisitor(), ...options }: PaperOptions & { decide?: Decide } = {},
): Promise<VisitRecord> {
  const visit: VisitRecord = { reason: null, persona, steps: [], pages: [], events: [] };
  const runId = newRunId();
  const end = await runVisit({
    double: new PaperDouble(site, options),
    decide,
    persona,
    request: {
      url: "https://practice.example/",
      device: "phone",
      locale: "en-GB",
      timezone: "UTC",
    },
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
