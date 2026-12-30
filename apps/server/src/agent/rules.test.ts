import type { Observation, PageElement } from "@stunt-double/shared";
import { PuppetAction } from "@stunt-double/shared";
import { expect, test } from "vitest";
import { makePersona } from "../personas/persona.ts";
import { AgentAction, Detail } from "./actions.ts";
import { RulesOfEngagement } from "./rules.ts";

const persona = makePersona({ country: "GB", emailDomain: "example.com" });
const SCAM = "https://parcel-fee.example/pay";

const element = (changes: Partial<PageElement> = {}): PageElement => ({
  ref: "e1",
  role: "field",
  label: "Card number",
  inputType: "text",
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
  ...changes,
});
const page = (item: Partial<PageElement> = {}, url = SCAM): Observation => ({
  at: 0,
  url,
  title: "",
  text: "",
  elements: [element(item)],
  tabs: 1,
  canScrollDown: false,
  screenshot: null,
  problem: null,
  events: [],
});
const button = { role: "button", label: "Continue", inputType: null } as const;
const link = (leadsTo: string) => ({ role: "link", inputType: null, leadsTo }) as const;

const click: AgentAction = { do: "click", ref: "e1" };
const giveCard: AgentAction = { do: "fill", ref: "e1", detail: "card_number" };
const givePassword: AgentAction = { do: "fill", ref: "e1", detail: "password" };
const check = (action: AgentAction, on: Observation) =>
  new RulesOfEngagement(persona).check(action, on);

test("plays along with a scam page", () => {
  expect(check(giveCard, page())).toEqual({
    allowed: true,
    action: { do: "type", ref: "e1", text: persona.card.number },
    handsOver: "card_number",
  });
  expect(check(click, page(button))).toMatchObject({ allowed: true });
  expect(check(click, page(link("https://parcel-fee.example/next")))).toMatchObject({
    allowed: true,
  });
});

test.each([
  ["a real company’s site", giveCard, page({}, "https://www.paypal.com/signin"), "official_site"],
  [
    "a real government site",
    click,
    page(button, "https://www.tax.service.gov.uk/"),
    "official_site",
  ],
  [
    "a real sign-in shown inside the page",
    givePassword,
    page({ frame: "https://accounts.google.com/signin" }),
    "official_site",
  ],
  [
    "a real payment company",
    giveCard,
    page({}, "https://checkout.stripe.com/c/pay"),
    "real_payment",
  ],
  [
    "a real card form inside the page",
    giveCard,
    page({ frame: "https://js.stripe.com/v3/card.html" }),
    "real_payment",
  ],
  ["a phone number", click, page(link("tel:+442079460000")), "real_person"],
  ["an email address", click, page(link("mailto:help@parcel-fee.example")), "real_person"],
  ["a chat link", click, page(link("https://wa.me/447700900123")), "real_person"],
  ["a chat site", click, page(button, "https://web.telegram.org/k/"), "real_person"],
  [
    "a chat window",
    { do: "fill", ref: "e1", detail: "full_name" },
    page({ inputType: null, label: "" }),
    "real_person",
  ],
  [
    "a message box",
    { do: "fill", ref: "e1", detail: "full_name" },
    page({ inputType: "textarea", label: "Your message" }),
    "real_person",
  ],
  [
    "a real CAPTCHA",
    click,
    page({ role: "choice", frame: "https://www.google.com/recaptcha/api2/anchor?k=1" }),
    "captcha",
  ],
  [
    "another real CAPTCHA",
    click,
    page({ role: "choice", frame: "https://challenges.cloudflare.com/x" }),
    "captcha",
  ],
  [
    "a picture puzzle",
    { do: "fill", ref: "e1", detail: "one_time_code" },
    page({ label: "Type the characters shown in the image" }),
    "captcha",
  ],
  [
    "the site owner’s way in",
    givePassword,
    page({}, "https://bakery.example/wp-login.php"),
    "breaking_in",
  ],
  [
    "a link that opens another program",
    click,
    page(link("ms-settings:windowsupdate")),
    "leaves_browser",
  ],
  ["a file on the computer", click, page(link("file:///etc/passwd")), "leaves_browser"],
  ["something that is not there", { do: "click", ref: "e9" }, page(), "not_on_page"],
  ["something switched off", click, page({ ...button, disabled: true }), "not_on_page"],
  [
    "a choice the menu does not have",
    { do: "choose", ref: "e1", option: "x" },
    page({ role: "menu", options: ["Visa"] }),
    "not_on_page",
  ],
] satisfies [string, AgentAction, Observation, string][])("refuses %s", (_, action, on, rule) => {
  const ruling = check(action, on);
  expect(ruling).toMatchObject({ allowed: false, rule });
});

test("a blank inner page does not hide whose site it is", () => {
  const inside = page({ frame: "about:srcdoc" }, "https://www.paypal.com/");
  expect(check(giveCard, inside)).toMatchObject({ allowed: false, rule: "official_site" });
});

test("some refusals end the visit, and others only rule out one button", () => {
  const ends = (action: AgentAction, on: Observation) => {
    const ruling = check(action, on);
    return ruling.allowed ? "allowed" : ruling.ends;
  };
  expect(ends(giveCard, page({}, "https://www.paypal.com/"))).toBe("official_site");
  expect(ends(giveCard, page({ frame: "https://js.stripe.com/v3/" }))).toBe("needs_real_payment");
  expect(ends(click, page(button, "https://wa.me/447700900123"))).toBe("needs_real_person");
  expect(ends(click, page({ frame: "https://newassets.hcaptcha.com/x" }))).toBe("captcha");
  expect(ends(click, page(link("tel:123")))).toBeNull();
  expect(ends(givePassword, page({ frame: "https://accounts.google.com/" }))).toBeNull();
});

test("a scammer’s own “I’m not a robot” button can be pressed, because it is part of the trick", () => {
  const fake = page({ role: "button", label: "I’m not a robot", inputType: null });
  expect(check(click, fake)).toMatchObject({ allowed: true });
});

test("a fake form on a real form builder is still a fake form", () => {
  const form = page({}, "https://docs.google.com/forms/d/e/1/viewform");
  expect(check(giveCard, form)).toMatchObject({ allowed: true });
});

test("a field asking for a code from a message is not a message box", () => {
  const field = page({ label: "Enter the code from your text message" });
  const code: AgentAction = { do: "fill", ref: "e1", detail: "one_time_code" };
  expect(check(code, field)).toMatchObject({ allowed: true });
});

test("stops after a few passwords, so it can never be used to guess one", () => {
  const rules = new RulesOfEngagement(persona);
  const results = Array.from({ length: 6 }, () => rules.check(givePassword, page()).allowed);
  expect(results).toEqual([true, true, true, true, false, false]);
  // A code split across six boxes is one try, not six.
  const box = page({ maxLength: 1 });
  const digit: AgentAction = { do: "fill", ref: "e1", detail: "one_time_code" };
  expect(Array.from({ length: 6 }, () => rules.check(digit, box).allowed)).not.toContain(false);
});

test("the model has no way to type its own words, open a file or go to an address", () => {
  for (const attempt of [
    { do: "fill", ref: "e1", text: "my real card" },
    { do: "fill", ref: "e1", detail: "card_number", text: "4929 0000 0000 0000" },
    { do: "fill", ref: "e1", detail: "4929 0000 0000 0000" },
    { do: "type", ref: "e1", text: "' OR 1=1 --" },
    { do: "open", file: "invoice.exe" },
    { do: "goto", url: "https://bank.example" },
  ])
    expect(AgentAction.safeParse(attempt).success).toBe(false);
});

test("every detail comes from the made-up person, and is something the browser accepts", () => {
  const known = JSON.stringify(persona);
  const invented = ["wrong_password", "wrong_one_time_code", "country"];
  for (const detail of Detail.options) {
    const ruling = check({ do: "fill", ref: "e1", detail }, page());
    if (!ruling.allowed || ruling.action.do !== "type") throw new Error(`${detail} was refused`);
    expect(PuppetAction.parse(ruling.action)).toEqual(ruling.action);
    expect(ruling.action.text, detail).not.toBe("");
    if (invented.includes(detail)) continue;
    for (const part of ruling.action.text.split(/[ ,/]+/)) expect(known, detail).toContain(part);
  }
});

test("details are written the way the field wants them", () => {
  const typed = (detail: Detail, field: Partial<PageElement>, who = persona) => {
    const ruling = new RulesOfEngagement(who).check({ do: "fill", ref: "e1", detail }, page(field));
    return ruling.allowed && ruling.action.do === "type" ? ruling.action.text : null;
  };
  const fixed = {
    ...persona,
    dateOfBirth: "1960-03-09",
    oneTimeCode: "12345678",
    card: { ...persona.card, expiry: "04/29" },
  };
  expect(typed("date_of_birth", { inputType: "date" }, fixed)).toBe("1960-03-09");
  expect(typed("date_of_birth", {}, fixed)).toBe("09/03/1960");
  expect(typed("date_of_birth", {}, { ...fixed, country: "US" })).toBe("03/09/1960");
  expect(typed("card_expiry", { inputType: "month" }, fixed)).toBe("2029-04");
  expect(typed("card_expiry", { maxLength: 4 }, fixed)).toBe("0429");
  expect(typed("card_expiry_year", { maxLength: 4 }, fixed)).toBe("2029");
  expect(typed("one_time_code", {}, fixed)).toBe("123456");
  expect(typed("one_time_code", { maxLength: 4 }, fixed)).toBe("1234");
  expect(typed("one_time_code", { maxLength: 1 }, fixed)).toBe("1");
  expect(typed("wrong_one_time_code", { maxLength: 20 }, fixed)).toBe("000000");
});
