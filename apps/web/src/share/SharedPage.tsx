import type { SharedVisit } from "@stunt-double/shared";
import { OUTCOME_NAMES } from "@stunt-double/shared/words";
import { useEffect, useState } from "react";
import { sharedVisit } from "../api.ts";
import type { Headline } from "../case/headline.ts";
import { AlreadyGave, VisitPage, type Look } from "../case/VisitPage.tsx";
import { goTo } from "../route.ts";

const GONE: Headline = {
  title: "This link doesn’t work any more.",
  text: "It ran out, or the person who shared it switched it off.",
};
const LOADING: Headline = { title: "Getting the film.", text: null };

/** What others see of a visit. Its owner sees the same thing before sharing it. */
export function Shared({ from, ...look }: Look & { from: string }) {
  const [visit, setVisit] = useState<SharedVisit | "gone">();
  useEffect(() => {
    let here = true;
    void sharedVisit(from).then((found) => {
      if (here) setVisit(found ?? "gone");
    });
    return () => {
      here = false;
    };
  }, [from]);

  const found = visit === "gone" ? undefined : visit;
  const verdict = found?.verdict;
  const bad = verdict && ["scam", "very_suspicious"].includes(verdict.outcome);
  return (
    <VisitPage
      {...look}
      headline={
        visit === "gone"
          ? GONE
          : verdict
            ? { title: `${OUTCOME_NAMES[verdict.outcome]}.`, text: verdict.headline }
            : LOADING
      }
      visit={found}
      from={from.replace(/\/shared$/, "")}
      address={
        found ? (found.practice ? `${found.address}, one of our own traps` : found.address) : null
      }
      over={visit !== undefined}
    >
      <div className="actions">
        {bad && <AlreadyGave />}
        {visit && (
          <button type="button" className={bad ? "plain" : "go"} onClick={() => goTo("/")}>
            Check a message
          </button>
        )}
      </div>
    </VisitPage>
  );
}
