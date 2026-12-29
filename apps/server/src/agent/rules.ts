import type {
  Observation,
  PageElement,
  Persona,
  PuppetAction,
  RequestedItem,
  StopReason,
} from "@stunt-double/shared";
import { belongsTo, officialOwner } from "../links/check-link.ts";
import { type AgentAction, answerFor, itemFor } from "./actions.ts";

/**
 * The limits that keep other people safe while a Double plays along. They are plain code between
 * the model's decision and the browser, so a page that fools the model still cannot get past them.
 */
export type Rule =
  | "not_on_page"
  | "official_site"
  | "real_payment"
  | "real_person"
  | "captcha"
  | "breaking_in"
  | "leaves_browser";

declare const approved: unique symbol;
/** An action that has passed the rules. Only `RulesOfEngagement` can make one. */
export type ApprovedAction = PuppetAction & { readonly [approved]: true };

export type Ruling =
  | { allowed: true; action: ApprovedAction; handsOver: RequestedItem | null }
  | {
      allowed: false;
      rule: Rule;
      /** Shown in the replay, and told to the model. */
      why: string;
      /** Set when there is nothing more the Double may do here. */
      ends: StopReason | null;
    };

const list = (sites: string) => sites.trim().split(/\s+/);

// Companies that move real money. A made-up card would be tried against a real payment system.
const PAYMENT_COMPANIES = list(`
  stripe.com stripe.network squareup.com square.link squarecdn.com braintreegateway.com adyen.com
  checkout.com worldpay.com klarna.com gocardless.com sumup.com mollie.com payu.com razorpay.com
  paystack.com paystack.co flutterwave.com revolut.com revolut.me monzo.me cash.app venmo.com wise.com
  shop.app shopifycs.com pay.google.com coinbase.com moonpay.com westernunion.com moneygram.com`);

// Where a message reaches a person.
const CHAT_SERVICES = list(`
  wa.me whatsapp.com t.me telegram.me telegram.org m.me messenger.com signal.me signal.group line.me
  discord.com discord.gg skype.com viber.com wechat.com tawk.to intercom.io intercomcdn.com crisp.chat
  livechatinc.com zendesk.com zdassets.com tidio.co drift.com olark.com`);
const CONTACT_SCHEMES = list(
  "tel sms mailto whatsapp tg skype callto facetime facetime-audio sip sips viber signal sgnl line imessage",
);

const CAPTCHA_SERVICES = list(`
  recaptcha.net hcaptcha.com challenges.cloudflare.com arkoselabs.com funcaptcha.com geetest.com
  captcha-delivery.com px-captcha.net friendlycaptcha.com friendlycaptcha.eu`);
const PICTURE_PUZZLE =
  /captcha|(characters|letters|text|code|numbers) (shown|in|from|you see)( in)? (the|this) (image|picture)/i;

const ADMIN_AREA =
  /\/(wp-login\.php|wp-admin|administrator|phpmyadmin|adminer|cpanel|whm|webmail|admin)(\/|$)/i;
const MESSAGE_BOX =
  /^(please )?((type|write|send|leave|enter|add) )?(us |a |an |your |the )*(message|comment|reply|review|question|enquiry)\b/i;

/** A wrong try, then a right one, each typed twice. More than that is guessing someone's password. */
const MAX_SECRET_TRIES = 4;

const refuse = (rule: Rule, why: string, ends: StopReason | null = null): Ruling => ({
  allowed: false,
  rule,
  why,
  ends,
});
const allow = (action: PuppetAction, handsOver: RequestedItem | null = null): Ruling => ({
  allowed: true,
  action: action as ApprovedAction,
  handsOver,
});

export class RulesOfEngagement {
  readonly #persona: Persona;
  readonly #secretsTyped = new Map<string, number>();

  constructor(persona: Persona) {
    this.#persona = persona;
  }

  /** Decides whether the Double may do this on this page, and turns it into what the browser does. */
  check(action: AgentAction, page: Observation): Ruling {
    switch (action.do) {
      case "scroll":
        return allow({ do: "scroll", direction: action.direction });
      case "back":
        return allow({ do: "back" });
      case "wait":
        return allow({ do: "wait", seconds: 2 });
    }

    const element = page.elements.find(({ ref }) => ref === action.ref);
    if (!element) return refuse("not_on_page", "That isn’t on the page any more.");
    if (element.disabled) return refuse("not_on_page", "That can’t be used yet.");
    const blocked = this.#blockedPlace(element, page) ?? this.#blockedLink(action, element);
    if (blocked) return blocked;

    switch (action.do) {
      case "click":
        return allow({ do: "click", ref: action.ref });
      case "choose":
        return element.role === "menu" && element.options.includes(action.option)
          ? allow({ do: "select", ref: action.ref, option: action.option })
          : refuse("not_on_page", "That choice isn’t in the menu.");
      case "fill":
        return this.#fill(action, element, page);
    }
  }

  /** Whose site this is decides most of it: some places may be looked at but never used. */
  #blockedPlace(element: PageElement, page: Observation): Ruling | null {
    // A blank inner page has no address of its own, so it counts as part of the page around it.
    const inner = element.frame === null ? null : addressOf(element.frame);
    const frame = inner?.hostname ? inner : null;
    const host = frame ? frame.hostname : addressOf(page.url)?.hostname;
    if (!host) return null;
    const isAt = (sites: string[]) => sites.some((site) => belongsTo(host, site));

    if (
      isAt(CAPTCHA_SERVICES) ||
      (frame && belongsTo(host, "google.com") && frame.pathname.startsWith("/recaptcha")) ||
      (element.role === "field" && PICTURE_PUZZLE.test(element.label))
    )
      return refuse("captcha", "This checks for real people, and the Double isn’t one.", "captcha");

    if (element.role === "link") return null;
    if (isAt(PAYMENT_COMPANIES))
      return refuse(
        "real_payment",
        "This belongs to a real payment company, so the Double stops here.",
        "needs_real_payment",
      );
    if (isAt(CHAT_SERVICES))
      return refuse(
        "real_person",
        "This would message a real person, so the Double stops here.",
        "needs_real_person",
      );
    const owner = officialOwner(host);
    if (owner)
      return refuse(
        "official_site",
        `This really is ${owner}, so the Double won’t give it made-up details.`,
        frame ? null : "official_site",
      );
    return null;
  }

  /** Links that would start a call, a message or another program. */
  #blockedLink(action: AgentAction, { leadsTo }: PageElement): Ruling | null {
    if (action.do !== "click" || leadsTo === null) return null;
    const address = addressOf(leadsTo);
    if (!address) return null;
    const scheme = address.protocol.slice(0, -1);
    if (
      CONTACT_SCHEMES.includes(scheme) ||
      CHAT_SERVICES.some((site) => belongsTo(address.hostname, site))
    )
      return refuse("real_person", "This would contact a real person, so the Double won’t use it.");
    if (!["http", "https", "javascript", "blob", "data", "about"].includes(scheme))
      return refuse("leaves_browser", "This would open another program on your device.");
    return null;
  }

  #fill(
    { ref, detail }: Extract<AgentAction, { do: "fill" }>,
    field: PageElement,
    page: Observation,
  ): Ruling {
    if (field.role !== "field") return refuse("not_on_page", "Nothing can be typed there.");
    // An editable area with no input type is how chat boxes are built.
    if (field.inputType === null || MESSAGE_BOX.test(field.label))
      return refuse("real_person", "This is for messaging someone, so the Double leaves it empty.");

    const address = addressOf(page.url);
    if (address && ADMIN_AREA.test(address.pathname))
      return refuse("breaking_in", "This is the way in for whoever runs the site, not visitors.");
    const item = itemFor(detail);
    if (item === "password" || (item === "one_time_code" && field.maxLength !== 1)) {
      const key = `${address?.hostname ?? ""} ${item}`;
      const tries = this.#secretsTyped.get(key) ?? 0;
      if (tries >= MAX_SECRET_TRIES)
        return refuse("breaking_in", "The Double has tried enough. More would be guessing.");
      this.#secretsTyped.set(key, tries + 1);
    }
    return allow({ do: "type", ref, text: answerFor(detail, this.#persona, field) }, item);
  }
}

function addressOf(url: string): URL | null {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}
