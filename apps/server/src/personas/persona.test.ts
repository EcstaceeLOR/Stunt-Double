import { expect, test } from "vitest";
import { Country } from "@stunt-double/shared";
import { likelyCountry } from "./country.ts";
import { makePersona } from "./persona.ts";
import { EXAMPLE_ACCOUNTS, isReservedPhone, TEST_CARDS } from "./reserved.ts";

const many = (country: Country) =>
  Array.from({ length: 200 }, () => makePersona({ country, emailDomain: "example.com" }));

test.each(Country.options)("nothing about a %s persona can belong to a real person", (country) => {
  for (const persona of many(country)) {
    expect(isReservedPhone(persona.phone), persona.phone).toBe(true);
    expect(TEST_CARDS.map((card) => card.number)).toContain(persona.card.number);
    expect(persona.bankAccount).toBe(EXAMPLE_ACCOUNTS[country]);
    expect(persona.email).toMatch(/^[a-z]+\.[a-z]+\d{4}@example\.com$/);
    expect(persona.street).toMatch(/teapot|théière|teekanne|tetera|teiera|theepot/i);
  }
});

test.each([
  "07911123456",
  "07700901000",
  "2125551234",
  "2125550200",
  "0639971234",
  "01713920100",
  "0491570000",
  "+447911123456",
  "",
])("%j is recognised as a number that could be real", (phone) => {
  expect(isReservedPhone(phone)).toBe(false);
});

test("a card passes the check digit test, and has not expired", () => {
  const now = new Date("2026-12-29");
  for (let i = 0; i < 100; i++) {
    const { card } = makePersona({ country: "GB", emailDomain: "example.com", now });
    const sum = Array.from(card.number)
      .reverse()
      .map((digit, index) => (index % 2 ? Number(digit) * 2 : Number(digit)))
      .reduce((total, n) => total + (n > 9 ? n - 9 : n), 0);
    expect(sum % 10).toBe(0);
    const [month = 0, year = 0] = card.expiry.split("/").map(Number);
    expect(Date.UTC(2000 + year, month - 1)).toBeGreaterThan(now.getTime());
  }
});

test("each run gets a different person", () => {
  expect(new Set(many("GB").map((p) => p.email)).size).toBeGreaterThan(190);
});

test.each([
  ["royalmail-fee.com", null, "GB"],
  ["parcel-fee.top", "Your parcel is held. Pay £1.99", "GB"],
  ["parcel-fee.top", "USPS: we need your zip code", "US"],
  ["konto-pruefung.de", null, "DE"],
  ["colis-suivi.top", "Votre colis est en attente", "FR"],
  ["claim.top", "GTBank: your BVN has been suspended", "NG"],
  ["example.com", null, "GB"],
])("%s with %j is aimed at %s", (host, message, country) => {
  expect(likelyCountry({ host }, message)).toBe(country);
});

test("the made-up person is named after the mailbox", () => {
  const email = "juni.marlowala1234@agentmail.to";
  const person = makePersona({ country: "IN", emailDomain: "example.com", email });
  expect(person).toMatchObject({ email, firstName: "Juni", lastName: "Marlowala" });
});
