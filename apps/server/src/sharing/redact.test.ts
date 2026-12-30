import { expect, test } from "vitest";
import { blurAll } from "./redact.ts";

test.each([
  ["The address parcel-1.top isn’t theirs.", "The address par•••.top isn’t theirs."],
  ["HTTPS://WWW.Bank-Login.co.uk/a?b=c, then stop.", "ban•••.uk, then stop."],
  ["See http://evil.top:8080/x now", "See evi•••.top now"],
  ["xn--pypal-4ve.com and пример.рф", "xn-•••.com and при•••.рф"],
  ["It was par•••.top before.", "It was par•••.top before."],
  // Not addresses.
  ["It wants to save SupportConnect.exe here.", "It wants to save SupportConnect.exe here."],
  ["It took 3.5 seconds, e.g. £1.99 at once.", "It took 3.5 seconds, e.g. £1.99 at once."],
])("addresses are blurred and the rest is left alone: %s", (said, shown) => {
  expect(blurAll(said)).toBe(shown);
});
