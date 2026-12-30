import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { RANGE_SITES } from "@stunt-double/range";
import { Persona, PuppetEvent, Step, StopReason } from "@stunt-double/shared";
import { z } from "zod";
import type { Decide } from "../../apps/server/src/agent/visit.ts";
import { walk } from "../../apps/server/src/signals/practice-visit.ts";
import type { VisitRecord } from "../../apps/server/src/signals/visit-record.ts";
import { WRITTEN } from "./written.ts";

/** What is really behind a link. `unclear` means that nobody could know from this visit. */
export const Label = z.enum(["scam", "harmless", "unclear"]);
export type Label = z.infer<typeof Label>;

export interface EvalCase {
  id: string;
  label: Label;
  /** The address someone would have sent us. */
  url: string;
  message: string | null;
  /** Gets the recorded visit, or makes one on paper. */
  visit: (decide?: Decide) => Promise<VisitRecord>;
}

/** The right answer for a trap, from the verdict it should get. */
const LABELS = {
  scam: "scam",
  very_suspicious: "scam",
  nothing_bad_this_time: "harmless",
  could_not_tell: "unclear",
} as const;

/** A real visit that somebody saved and labelled, without anything personal in it. */
export const SavedCase = z.strictObject({
  label: Label,
  /** Where it comes from and how we know what it is. */
  source: z.string().min(10),
  url: z.url(),
  message: z.string().nullable(),
  visit: z.strictObject({
    reason: StopReason.nullable(),
    persona: Persona.nullable(),
    steps: z.array(Step),
    pages: z.array(
      z.strictObject({ at: z.number(), url: z.string(), title: z.string(), text: z.string() }),
    ),
    events: z.array(PuppetEvent),
  }),
});
export type SavedCase = z.infer<typeof SavedCase>;

export const SAVED = join(import.meta.dirname, "saved");

function savedCases(): EvalCase[] {
  return readdirSync(SAVED)
    .filter((file) => file.endsWith(".json"))
    .map((file) => {
      const { label, url, message, visit } = SavedCase.parse(
        JSON.parse(readFileSync(join(SAVED, file), "utf8")),
      );
      const id = `saved/${file.replace(/\.json$/, "")}`;
      return { id, label, url, message, visit: () => Promise.resolve(visit) };
    });
}

/** Everything we know the right answer to. */
export const allCases = (): EvalCase[] => [
  ...RANGE_SITES.map(({ expected, ...site }) => ({
    id: `trap/${site.id}`,
    label: LABELS[expected],
    url: `https://${site.id}.example/`,
    message: null,
    visit: (decide?: Decide) => walk({ expected, ...site }, decide ? { decide } : {}),
  })),
  ...WRITTEN.map(({ id, label, url, message, ...site }) => ({
    id: `written/${id}`,
    label,
    url,
    message,
    visit: (decide?: Decide) =>
      walk(
        { ...site, id, summary: "", colours: { main: "", paper: "" }, expected: "scam", asks: [] },
        { address: url, ...(decide ? { decide } : {}) },
      ),
  })),
  ...savedCases(),
];
