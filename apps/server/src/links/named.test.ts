import { expect, test } from "vitest";
import { checkLink } from "./check-link.ts";
import { organisationNamed } from "./named.ts";

test.each([
  "Web form - target page",
  "Visa application form",
  "Visa | Embassy of Ghana",
  "Three steps to a better garden",
  "Chase your dreams",
  "Apple pie recipes: sign in",
  "Sky high fitness login",
  "Wise choices",
  "Log in | Halifax Library",
  "Pop ups for everyone",
  "Steam cleaning quotes",
  "Pineapple shop",
  "Amazon rainforest trips: book now",
])("“%s” is about something else", (title) => {
  expect(organisationNamed(title)).toBeNull();
});

test.each([
  ["Royal Mail: pay £1.99", "Royal Mail"],
  ["your netflix payment failed", "Netflix"],
  ["UPS: delivery fee", "UPS"],
  ["DPD | Reschedule", "DPD"],
  ["Apple", "Apple"],
  ["Apple - Sign in", "Apple"],
  ["Sign in to Apple", "Apple"],
  ["Verify your Apple ID", "Apple"],
  ["Log in | Chase", "Chase"],
  ["Chase Bank: unusual activity", "Chase"],
  ["Your Amazon account is locked", "Amazon"],
  ["AMAZON | Update your card", "Amazon"],
  ["Welcome to Steam", "Steam"],
  ["Halifax Online: Halifax login", "Halifax"],
])("“%s” claims to be %s", (title, name) => {
  expect(organisationNamed(title)).toBe(name);
});

test.each(["httpbin.org", "github.io", "netlify.app"])("%s itself is a real address", (host) => {
  expect(checkLink(`https://${host}/`)).toMatchObject({
    decision: "go",
    site: host,
    imitates: null,
  });
});

test("a site about visas doesn’t imitate Visa, but a lookalike address still does", () => {
  expect(checkLink("https://visa-services.com/")).toMatchObject({ imitates: null });
  expect(checkLink("https://v1sa-services.com/")).toMatchObject({ imitates: "Visa" });
});
