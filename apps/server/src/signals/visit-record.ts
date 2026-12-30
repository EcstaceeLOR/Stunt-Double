import { type Persona, PuppetEvent, type Run, type Step } from "@stunt-double/shared";
import { z } from "zod";
import type { CaseStore } from "../store/case-store.ts";
import type { EvidenceFiles } from "../store/evidence-files.ts";

const SeenPage = z.object({ url: z.string(), title: z.string(), text: z.string() });
export type SeenPage = z.infer<typeof SeenPage> & { at: number };

/** One visit as it was recorded. Everything that judges a visit works from this and nothing else. */
export interface VisitRecord {
  reason: Run["stopReason"];
  persona: Persona | null;
  steps: Step[];
  /** Every page as it was seen, in order. A step belongs to the page with the same time. */
  pages: SeenPage[];
  events: PuppetEvent[];
}

export async function readVisit(
  store: CaseStore,
  files: EvidenceFiles,
  run: Run,
): Promise<VisitRecord> {
  const pages: SeenPage[] = [];
  const events: PuppetEvent[] = [];
  for (const { kind, sha256, at } of store.evidence(run.id)) {
    if (kind !== "page_text" && kind !== "events") continue;
    const content: unknown = JSON.parse((await files.get(sha256)).toString("utf8"));
    if (kind === "page_text") pages.push({ ...SeenPage.parse(content), at });
    else events.push(...z.array(PuppetEvent).parse(content));
  }
  const { stopReason: reason, persona } = run;
  return { reason, persona, steps: store.steps(run.id), pages, events };
}

/** The things nobody should hand to a page they are not sure of. */
export const SENSITIVE = new Set<Step["requested"][number]>([
  "password",
  "card_number",
  "card_expiry",
  "card_security_code",
  "bank_account",
  "one_time_code",
  "national_id",
  "id_photo",
  "crypto_phrase",
  "remote_access",
  "money_transfer",
]);
