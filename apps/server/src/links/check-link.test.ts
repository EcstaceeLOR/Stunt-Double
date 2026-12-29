import { expect, test } from "vitest";
import { LinkCheck } from "@stunt-double/shared";
import { checkLink, findLinks } from "./check-link.ts";

/** Checks a link that is expected to be allowed through, or asked about. */
function read(link: string) {
  const result = LinkCheck.parse(checkLink(link));
  if (result.decision === "refuse") throw new Error(`${link} was refused: ${result.reason}`);
  return result;
}
const refusal = (link: string) => {
  const result = checkLink(link);
  return result.decision === "refuse" ? result.reason : `allowed (${result.url})`;
};

test.each([
  ["http://localhost:7070/act", "private_address"],
  ["http://127.0.0.1/", "private_address"],
  ["http://127.1/", "private_address"],
  ["http://2130706433/", "private_address"],
  ["http://0x7f.0.0.1/", "private_address"],
  ["http://0177.0.0.1/", "private_address"],
  ["http://%31%32%37.0.0.1/", "private_address"],
  ["http://127。0。0。1/", "private_address"],
  ["http://①②⑦.0.0.1/", "private_address"],
  ["http://169.254.169.254/latest/meta-data", "private_address"],
  ["http://[::1]/", "private_address"],
  ["http://[::ffff:10.0.0.1]/", "private_address"],
  ["http://sprite.internal/v1/gateway", "private_address"],
  ["http://SPRITE.INTERNAL./", "private_address"],
  ["http://user@10.0.0.1/", "private_address"],
  ["https://example.com:8443/", "unusual_port"],
  ["https://parcel.notarealending/", "unknown_domain"],
  ["https://co.uk/", "unknown_domain"],
  ["javascript:alert(1)", "not_a_web_link"],
  ["file:///etc/passwd", "not_a_web_link"],
  ["data:text/html,hello", "not_a_web_link"],
  ["mailto:june@example.com", "not_a_web_link"],
  ["tel:+447700900123", "not_a_web_link"],
  ["hello there", "not_a_link"],
  ["parcel", "not_a_link"],
  ["", "not_a_link"],
  [`https://example.com/${"a".repeat(5000)}`, "too_long"],
])("%s is refused", (link, reason) => {
  expect(refusal(link)).toBe(reason);
});

test.each([
  ["example.com/pay", "https://example.com/pay"],
  ["  <https://example.com/pay>  ", "https://example.com/pay"],
  ["hxxps://example[.]com/pay", "https://example.com/pay"],
  ["https://exam\u200Bple.com/pay", "https://example.com/pay"],
  ["https://paypal.com@example.com/pay", "https://example.com/pay"],
  ["HTTPS://EXAMPLE.COM:443/Pay", "https://example.com/Pay"],
])("%s is read as %s", (link, expected) => {
  expect(read(link).url).toBe(expected);
});

test.each([
  ["https://xn--pypal-4ve.com", "PayPal"],
  ["https://раураl.com", "PayPal"],
  ["https://paypa1.com", "PayPal"],
  ["https://paypal-secure.com", "PayPal"],
  ["https://paypalsecure.net", "PayPal"],
  ["https://paypal.com.verify-id.net", "PayPal"],
  ["https://paypal.shop", "PayPal"],
  ["https://royalmail-redelivery.com", "Royal Mail"],
  ["https://royalmail.parcel-fee.top", "Royal Mail"],
  ["https://royalmail.github.io", "Royal Mail"],
  ["https://www.rnicrosoft.com", "Microsoft"],
  ["https://netfl1x-billing.com", "Netflix"],
  ["https://netfilx.com", "Netflix"],
  ["https://dhl-parcel.info", "DHL"],
  ["https://hmrc.gov.uk.refund-claim.com", "HMRC"],
  ["https://apple-id-verify.com", "Apple"],
  ["https://mybarclaysonline.com", "Barclays"],
  ["https://usps-tracking.top", "USPS"],
])("%s imitates %s", (link, organisation) => {
  expect(read(link)).toMatchObject({ imitates: organisation, official: null });
});

test.each([
  "https://appletreefarm.co.uk",
  "https://apple-orchard.com",
  "https://revolt.tv",
  "https://payal.com",
  "https://target-shooting.org",
  "https://amazonrainforest.org",
  "https://skyscanner.net",
  "https://wise-owl-books.com",
  "https://threerivers.org",
  "https://münchen.de",
  "https://amazon.com.tr",
  "https://bbc.co.uk",
  "https://fly.io",
])("%s is not accused of imitating anyone", (link) => {
  expect(read(link).imitates).toBeNull();
});

test.each([
  ["https://www.paypal.com/signin", "PayPal"],
  ["https://track.royalmail.com/abc", "Royal Mail"],
  ["https://www.gov.uk/pay", "a government"],
  ["https://www.service.gov.uk", "a government"],
  ["https://www.irs.gov", "IRS"],
  ["https://evil.com/paypal.com", null],
  ["https://notpaypal.com", null],
  ["https://docs.google.com/forms/d/e/1/viewform", null],
  ["https://sites.google.com/view/parcel", null],
])("%s belongs to %s", (link, official) => {
  expect(read(link).official).toBe(official);
});

test("pages anyone can make on a real site are marked", () => {
  expect(read("https://docs.google.com/forms/d/e/1/viewform").anyoneCanPost).toBe(true);
  expect(read("https://www.facebook.com/marketplace")).toMatchObject({
    official: "Facebook",
    anyoneCanPost: true,
  });
  expect(read("https://www.paypal.com").anyoneCanPost).toBe(false);
});

const uuid = "3f2b8c1a-9d4e-4f6a-8b7c-1e2d3c4b5a69";
test.each([
  ["https://example.com/reset-password", "password_reset"],
  ["https://example.com/account/password/reset?u=1", "password_reset"],
  ["https://example.com/ResetPassword.aspx", "password_reset"],
  ["https://example.com/forgot_password", "password_reset"],
  [`https://example.com/reset/${uuid}`, "password_reset"],
  [`https://example.com/%72eset-password?token=${uuid}`, "password_reset"],
  [`https://example.com/magic-link?token=${uuid}`, "sign_in"],
  [`https://example.com/login?token=${uuid}`, "sign_in"],
  [`https://example.com/invite/${uuid}`, "invitation"],
  [`https://example.com/verify-email?code=482913`, "confirmation"],
  [`https://example.com/payments/approve?key=${uuid}`, "approval"],
  ["https://example.com/unsubscribe", "unsubscribe"],
  [`https://example.com/file?signature=${"a1B2c3".repeat(5)}`, "secret_token"],
  [`https://t.co/redirect?to=https%3A%2F%2Fexample.com%2Freset-password`, "password_reset"],
])("%s is asked about first", (link, kind) => {
  const result = read(link);
  expect(result.decision).toBe("ask");
  expect(result.concerns.map((c) => c.kind)).toContain(kind);
});

test.each([
  "https://parcel-fee.example.com/login",
  "https://example.com/verify-account",
  "https://example.com/pay?id=48213",
  "https://bit.ly/3xYz12",
  "https://example.com/blog/how-to-choose-a-strong-passphrase-in-2026",
  "https://example.com/products/wireless-mouse-m185-grey-2-pack",
])("%s goes straight through", (link) => {
  expect(read(link).decision).toBe("go");
});

test("redirects are followed on paper, however deeply they are wrapped", () => {
  const inner = "https://parcel-fee.top/pay";
  const wrap = (link: string) => `https://www.google.com/url?q=${encodeURIComponent(link)}`;
  expect(read(wrap(inner))).toMatchObject({ site: "parcel-fee.top", official: null });
  expect(read(wrap(wrap(inner))).url).toBe(inner);
  expect(
    read(`https://eur01.safelinks.protection.outlook.com/?url=${encodeURIComponent(inner)}`).url,
  ).toBe(inner);
  expect(read(`https://example.com/out?next=${encodeURIComponent(inner)}`).leadsTo).toBe(inner);
  expect(read(`https://example.com/out?next=${btoa(inner)}`).leadsTo).toBe(inner);
  expect(refusal(wrap("http://169.254.169.254/"))).toBe("private_address");
  expect(refusal("https://example.com/out?next=http%3A%2F%2F10.0.0.1%2F")).toBe("private_address");
  // A link wrapped in itself forever has to stop somewhere.
  expect(read(Array.from({ length: 9 }).reduce<string>((link) => wrap(link), inner)).official).toBe(
    "Google",
  );
});

test("personal details in a link are found and can be swapped out", () => {
  const plain = read("https://parcel.example.com/pay?email=june.marlow%40post.com&ref=22");
  expect(plain.personalDetails).toEqual(["email"]);
  expect(plain.withoutPersonalDetails).toBe(
    "https://parcel.example.com/pay?email=visitor%40example.com&ref=22",
  );
  const hidden = read(`https://parcel.example.com/#${btoa("june.marlow@post.com")}`);
  expect(hidden.personalDetails).toEqual(["email"]);
  expect(hidden.withoutPersonalDetails).not.toContain(btoa("june.marlow@post.com"));
  expect(
    read("https://parcel.example.com/?phone=%2B447911123456&first_name=June").personalDetails,
  ).toEqual(["phone", "name"]);
  expect(read("https://parcel.example.com/pay?ref=22").withoutPersonalDetails).toBeNull();
});

test("links are picked out of a pasted message", () => {
  expect(
    findLinks(
      "Royal Mail: your parcel is held. Pay £1.99 at royalmail-fee.com/pay, or see https://bit.ly/3x. Sent by june@example.com at 10.30",
    ),
  ).toEqual(["royalmail-fee.com/pay", "https://bit.ly/3x"]);
  expect(findLinks("Thanks.See you at 5.Bring e.g. cake")).toEqual([]);
});
