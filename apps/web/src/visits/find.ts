import type { PastVisit } from "@stunt-double/shared";
import { OUTCOME_NAMES } from "@stunt-double/shared/words";

/** What a poster says at the top. */
export function titleOf({ outcome, status }: Pick<PastVisit, "outcome" | "status">): string {
  if (outcome) return OUTCOME_NAMES[outcome];
  if (status === "cancelled") return "Called off";
  return status === "failed" ? "It didn’t work" : "Still going";
}

/** The visits with all of these words somewhere on their poster, and with this title. */
export function findVisits(visits: PastVisit[], words: string, title: string | null): PastVisit[] {
  const wanted = words.toLowerCase().split(/\s+/).filter(Boolean);
  return visits.filter((visit) => {
    const own = titleOf(visit);
    const text = `${own} ${visit.host} ${visit.headline ?? ""}`.toLowerCase();
    return (title === null || own === title) && wanted.every((word) => text.includes(word));
  });
}
