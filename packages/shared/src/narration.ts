import type { SharedVisit } from "./live.ts";
import type { RequestedItem } from "./model.ts";
import { SITE_ADDRESS } from "./site-address.ts";
import { ITEM_NAMES, OUTCOME_NAMES } from "./words.ts";

type Run = SharedVisit["runs"][number];
interface Visit {
  run: Pick<Run, "steps" | "persona">;
  verdict: Pick<
    NonNullable<SharedVisit["verdict"]>,
    "outcome" | "headline" | "turningPoint"
  > | null;
}

/** Why an answer is worth nothing, for the things people worry about most. */
const WORTHLESS: Partial<Record<RequestedItem, (name: string) => string>> = {
  password: (name) => `${name} types one that never existed.`,
  card_number: (name) => `The card ${name} gives doesn’t exist.`,
  one_time_code: (name) => `Nobody sent ${name} one, so this one is made up.`,
  crypto_phrase: (name) => `The ones ${name} types open nothing.`,
  national_id: (name) => `The one ${name} gives belongs to nobody.`,
  bank_account: (name) => `The one ${name} gives doesn’t exist.`,
};

const ended = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);

/**
 * The film in words, one line for every step. Made only from what was recorded and from the
 * verdict, which was itself checked against the record, so it can’t say more than we know. No line
 * has an address in it, so nobody is told where to go.
 */
export function narrate({ run, verdict }: Visit): string[] {
  const name = run.persona?.firstName ?? "The Double";
  const known = new Set<RequestedItem>();
  let filling = false;

  const lineFor = (step: Run["steps"][number]): string => {
    // Our own rules wrote this note, and it says why.
    if (step.blockedBy !== null) return ended(step.note);
    const given = step.handedOver.find((item) => item !== "other");
    if (given) {
      known.add(given);
      const item = ITEM_NAMES[given];
      const start = filling ? `Then it wants ${item}.` : `It asks for ${item}.`;
      const answer = WORTHLESS[given]?.(name) ?? (filling ? "" : `${name} makes something up.`);
      filling = true;
      return `${start} ${answer}`.trim();
    }
    filling = false;
    const wanted = step.requested.find((item) => item !== "other" && !known.has(item));
    if (wanted) known.add(wanted);
    const said = [
      wanted ? `It wants ${ITEM_NAMES[wanted]}.` : "",
      step.action === "click" && step.target?.label
        ? `${name} taps “${step.target.label.slice(0, 60).trim()}”.`
        : "",
    ].filter(Boolean);
    return said.join(" ") || ended(step.note);
  };

  return run.steps.map((step, index) => {
    const last = index === run.steps.length - 1;
    const said = last && verdict && step.action === "finish" ? [] : [lineFor(step)];
    if (step.id === verdict?.turningPoint) said.push("This is where it would have cost you.");
    if (last && verdict) said.push(`${OUTCOME_NAMES[verdict.outcome]}.`, ended(verdict.headline));
    return said.join(" ").replace(SITE_ADDRESS, "that site");
  });
}
