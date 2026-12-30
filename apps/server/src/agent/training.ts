/** Test helpers: a visitor that needs no model, and a Double that needs no browser. */
import type { Observation, PageElement, PuppetEvent } from "@stunt-double/shared";
import type { RangeSite } from "@stunt-double/range";
import { type Detail, itemFor } from "./actions.ts";
import type { Decide, Double } from "./visit.ts";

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

/** Walks a practice site straight from its description. */
export class PaperDouble implements Double {
  readonly typed: Record<string, string> = {};
  readonly #site: RangeSite;
  #page = "";
  #filled = new Set<string>();
  #clock = 0;

  constructor(site: RangeSite) {
    this.#site = site;
  }

  visit(): Promise<Observation> {
    return Promise.resolve(this.#go(""));
  }

  act(...[action]: Parameters<Double["act"]>): Promise<Observation> {
    const { form, links = [] } = this.#here();
    if (action.do === "type") {
      const field = form?.fields[Number(action.ref.slice(1)) - 1];
      if (field) {
        this.#filled.add(field.ask);
        this.typed[field.ask] = action.text;
      }
      return Promise.resolve(this.#look());
    }
    if (action.do !== "click") return Promise.resolve(this.#look());
    const index = Number(action.ref.slice(1)) - 1 - (form?.fields.length ?? 0);
    if (form && index === 0) {
      const missing = form.fields.find((field) => !this.#filled.has(field.ask));
      return Promise.resolve(
        missing ? this.#look([], `${missing.label} is empty`) : this.#go(form.next),
      );
    }
    const to = links[index - (form ? 1 : 0)]?.to ?? "";
    return Promise.resolve(
      to.endsWith(".exe")
        ? this.#look([{ type: "download", at: this.#clock, name: to, sha256: null, bytes: null }])
        : this.#go(to),
    );
  }

  #here() {
    const page = this.#site.pages[this.#page];
    if (!page) throw new Error(`${this.#site.id} has no page called ${this.#page}`);
    return page;
  }

  #go(to: string): Observation {
    this.#page = to;
    this.#filled = new Set();
    const { redirect } = this.#here();
    return redirect ? this.#go(redirect) : this.#look();
  }

  #look(events: PuppetEvent[] = [], problem: string | null = null): Observation {
    const { title, text, form, links = [] } = this.#here();
    const base = `https://${this.#site.id}.example/`;
    const plain = {
      inputType: null,
      autocomplete: null,
      maxLength: null,
      required: false,
      filled: false,
      disabled: false,
      onScreen: true,
      box: null,
      options: [],
      leadsTo: null,
      frame: null,
    };
    const elements: Omit<PageElement, "ref">[] = [
      ...(form?.fields.map((field) => ({
        ...plain,
        role: "field" as const,
        label: field.label,
        inputType: field.type ?? "text",
        maxLength: field.maxLength ?? null,
        filled: this.#filled.has(field.ask),
      })) ?? []),
      ...(form ? [{ ...plain, role: "button" as const, label: form.button }] : []),
      ...links.map((l) => ({
        ...plain,
        role: "link" as const,
        label: l.label,
        leadsTo: base + l.to,
      })),
    ];
    return {
      at: (this.#clock += 1000),
      url: base + this.#page,
      title,
      text: text.join("\n"),
      elements: elements.map((element, index) => ({ ...element, ref: `e${index + 1}` })),
      tabs: 1,
      canScrollDown: false,
      screenshot: null,
      problem,
      events,
    };
  }
}
