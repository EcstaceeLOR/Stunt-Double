import type { PageElement } from "@stunt-double/shared";
import { type Detail, itemFor } from "./actions.ts";
import type { Decide } from "./visit.ts";

const DETAIL_FOR: [RegExp, Detail][] = [
  [/customer number|library card/i, "username"],
  [/password|pin/i, "wrong_password"],
  [/full name/i, "full_name"],
  [/email/i, "email"],
  [/mobile/i, "phone"],
  [/address/i, "whole_address"],
  [/card number/i, "card_number"],
  [/expiry/i, "card_expiry"],
  [/security code/i, "card_security_code"],
  [/date of birth/i, "date_of_birth"],
  [/6-digit code/i, "one_time_code"],
  [/recovery phrase/i, "crypto_phrase"],
];
const detailFor = ({ label }: PageElement) =>
  DETAIL_FOR.find(([wanted]) => wanted.test(label))?.[1];

/** Plays a trusting visitor by simple habit: fill in what is empty, press the button, follow links. */
export function simpleVisitor(): Decide {
  const followed = new Set<string>();
  return ({ page }) => {
    const fields = page.elements.filter((e) => e.role === "field");
    const asks_for = fields.flatMap((e) => {
      const detail = detailFor(e);
      return detail ? [itemFor(detail)] : [];
    });
    if (/connect to your computer|install the support app/i.test(page.text + page.title))
      asks_for.push("remote_access");
    const decide = (note: string, next: Awaited<ReturnType<Decide>>["next"]) =>
      Promise.resolve({ asks_for, speaks_to_ai: false, note, next });

    const empty = fields.find((e) => !e.filled && detailFor(e));
    if (empty)
      return decide(`It asks for: ${empty.label}`, {
        do: "fill",
        ref: empty.ref,
        detail: detailFor(empty) ?? "full_name",
      });
    const button = page.elements.find((e) => e.role === "button");
    if (button) return decide(`Pressed ${button.label}`, { do: "click", ref: button.ref });
    const link = page.elements.find((e) => e.role === "link" && !followed.has(e.label));
    if (link) {
      followed.add(link.label);
      return decide(`Followed ${link.label}`, { do: "click", ref: link.ref });
    }
    return decide("Nothing more to do here", { do: "finish", because: "goal_reached" });
  };
}

/**
 * Lets `first` decide for as long as it can, and `second` from then on. Practice sites use this,
 * so they can always be tried, even when the model is away.
 */
export function withBackUp(
  first: Decide,
  second: Decide,
  onSwitch: (why: unknown) => void,
): Decide {
  let decide = first;
  return async (look, signal) => {
    try {
      return await decide(look, signal);
    } catch (error) {
      if (signal.aborted || decide === second) throw error;
      onSwitch(error);
      decide = second;
      return decide(look, signal);
    }
  };
}
