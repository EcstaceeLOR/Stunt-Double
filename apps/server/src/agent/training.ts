/** A test helper: a Double that needs no browser. */
import type { Observation, PageElement, PuppetEvent } from "@stunt-double/shared";
import type { RangeSite } from "@stunt-double/range";
import type { Double } from "./visit.ts";

export interface PaperOptions {
  hidden?: boolean;
  /** Where the site pretends to be. */
  address?: string;
}

/** Walks a practice site straight from its description. */
export class PaperDouble implements Double {
  readonly typed: Record<string, string> = {};
  readonly #site: RangeSite;
  #page = "";
  #filled = new Set<string>();
  #clock = 0;

  readonly #address: string;

  /** `hidden` is for a visitor the site doesn’t want to show itself to. */
  constructor(
    site: RangeSite,
    { hidden = false, address = `https://${site.id}.example/` }: PaperOptions = {},
  ) {
    this.#address = address;
    this.#site = hidden && site.decoy ? { ...site, pages: { "": site.decoy } } : site;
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
    const base = this.#address;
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
