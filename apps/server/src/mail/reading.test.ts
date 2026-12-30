import { expect, test } from "vitest";
import type { Letter } from "./agentmail.ts";
import {
  crowdOf,
  filesIn,
  linksIn,
  messageIn,
  pictureIn,
  senderOf,
  wantsDeleting,
} from "./reading.ts";

const US = "stunt-double-1@agentmail.to";
const SITE = "https://stunt.example.net";
const letter = (more: Partial<Letter> = {}): Letter => ({
  id: "<1@example.org>",
  at: 0,
  from: "Ada Smith <Ada@Example.org>",
  to: [`Stunt Double <${US}>`],
  subject: "Fwd: Your parcel",
  text: "",
  html: "",
  newText: "",
  headers: {},
  answers: [],
  files: [],
  checks: { dkim: "pass", dkimDomain: "example.org", dmarc: "pass" },
  ...more,
});

test("an answer goes to a sender who is proven, and to nobody else", () => {
  expect(senderOf(letter(), US)).toEqual({ sender: "ada@example.org" });
  // Many small sites have no rules of their own, but their mail is signed.
  const signed = { dkim: "pass", dkimDomain: "mail.example.org", dmarc: "none" };
  expect(senderOf(letter({ checks: signed }), US)).toEqual({ sender: "ada@example.org" });

  const refused: Partial<Letter>[] = [
    { checks: {} },
    { checks: { dmarc: "fail", dkim: "pass", dkimDomain: "example.org" } },
    { checks: { dmarc: "none", dkim: "pass", dkimDomain: "evil.example" } },
    { checks: { dmarc: "none", dkim: "pass", dkimDomain: "notexample.org" } },
    { checks: { dmarc: "none", dkim: "fail", dkimDomain: "example.org" } },
    // Two names in one, so that it isn’t clear which of them was checked.
    { from: '"Ada <ada@example.org>" <eve@evil.example>' },
    { from: "ada@example.org, eve@evil.example" },
    { from: "" },
    // Passed on by a rule in Ada’s mailbox, so the sender is still the scammer.
    { from: "Royal Mail <post@evil.example>", to: ["ada@example.org"] },
    { checks: { dmarc: "pass", passedOnBy: "google.com" } },
    // Two machines that answer each other would never stop.
    { from: `Stunt Double <${US}>` },
    { headers: { "auto-submitted": "auto-replied" } },
    { headers: { precedence: "bulk" } },
    { headers: { "list-unsubscribe": "<https://news.example/off>" } },
  ];
  for (const more of refused) expect(senderOf(letter(more), US)).toHaveProperty("ignored");
});

test("finds the trap behind a button, and not the sender’s own site above it", () => {
  const html = `<div>Is this real? <a href="https://adas-bakery.example">Ada’s bakery</a></div>
    <div class="gmail_quote">---------- Forwarded message ---------<br>
    <a href="https://www.royalmail.com/">Royal Mail</a>
    <a class="b" href='https://parcel-fee.top/pay?id=1&amp;x=2'>Pay £1.99</a>
    <a href="https://parcel-fee.top/pay?id=1&amp;x=2">again</a> <a href="mailto:a@b.top">write</a></div>`;
  expect(linksIn(letter({ html }), SITE)).toEqual([
    "https://parcel-fee.top/pay?id=1&x=2",
    "https://www.royalmail.com/",
  ]);
  const text = `See ${SITE}/visits\n\nBegin forwarded message:\n\nFrom: Post\nPay at bad-post.top/fee now`;
  expect(linksIn(letter({ text }), SITE)).toEqual(["bad-post.top/fee"]);
  expect(messageIn(letter({ text }))).toMatch(/^Begin forwarded message:\n\nFrom: Post/);
});

test("reads the words of an email that only has a layout", () => {
  const html = `<style>p{color:red}</style><p>Dear&nbsp;Ada,</p><p>your card is &#163;5 short<br>Pay</p><script>x()</script>`;
  expect(messageIn(letter({ html }))).toBe("Dear Ada,\nyour card is £5 short\nPay");
});

test("sees a link that its layout tries to hide", () => {
  const html = `<a title=">" href="https://bad-post.top/pay">Pay</a> 1 < 2 <a href=https://b.top>x`;
  expect(linksIn(letter({ html }), SITE)).toEqual(["https://bad-post.top/pay", "https://b.top"]);
});

test("a huge or broken email doesn’t hold anything up", () => {
  const started = performance.now();
  const pieces = "<a |<a href=|<a href='|<!--|<style>|<p>|<|&|&#1|http://|a.|-|-- | |\n |=\"";
  for (const piece of pieces.split("|")) {
    const long = piece.repeat(400_000 / piece.length);
    linksIn(letter({ html: long }), SITE);
    linksIn(letter({ text: long }), SITE);
  }
  expect(performance.now() - started).toBeLessThan(5000);
});

test("names files so that they can’t be tapped, and only takes pictures that it can read", () => {
  const files = [
    { id: "1", name: "Invoice.evil.top/x.pdf", type: "application/pdf", bytes: 10 },
    { id: "2", name: "", type: "image/heic", bytes: 10 },
    { id: "3", name: "big.png", type: "image/png", bytes: 9_000_000 },
    { id: "4", name: "shot.png", type: "image/png", bytes: 10 },
  ];
  expect(filesIn(letter({ files }))).toEqual([
    "Invoice evil top x (pdf)",
    "a file",
    "big (png)",
    "shot (png)",
  ]);
  expect(pictureIn(letter({ files }), 1000)?.id).toBe("4");
});

test("knows when somebody wants it deleted", () => {
  for (const newText of ["Delete", "delete it.", "Please delete this\n\nAda", "DELETE EVERYTHING!"])
    expect(wantsDeleting(letter({ newText }))).toBe(true);
  for (const newText of ["Don’t delete it", "Delete your account at bad.top", "Is it real?", ""])
    expect(wantsDeleting(letter({ newText }))).toBe(false);
});

test("somebody with a domain of their own counts once, however many addresses they make", () => {
  expect(crowdOf("a1@evil.example")).toBe(crowdOf("a2@evil.example"));
  expect(crowdOf("a1@gmail.com")).not.toBe(crowdOf("a2@gmail.com"));
});
