import { expect, test } from "vitest";
import { isLocalName, isPublicAddress } from "./addresses.ts";

test.each(["1.1.1.1", "93.184.216.34", "2606:4700:4700::1111"])("%s is public", (ip) => {
  expect(isPublicAddress(ip)).toBe(true);
});

test.each([
  "127.0.0.1",
  "0.0.0.0",
  "10.1.2.3",
  "172.31.255.255",
  "192.168.1.1",
  "169.254.169.254",
  "100.64.0.1",
  "224.0.0.1",
  "255.255.255.255",
  "::1",
  "::",
  "fe80::1",
  "fc00::1",
  "fdaa::3",
  "::ffff:127.0.0.1",
  "::ffff:a00:1",
  "64:ff9b::7f00:1",
  "2002:7f00:1::",
  "not-an-ip",
  "",
])("%s is not public", (ip) => {
  expect(isPublicAddress(ip)).toBe(false);
});

test("names from private networks are recognised", () => {
  for (const name of ["localhost", "sprite.internal", "a.b.INTERNAL.", "printer.local", "router"])
    expect(isLocalName(name)).toBe(true);
  for (const name of ["example.com", "internal.example.com", "93.184.216.34", "[::1]"])
    expect(isLocalName(name)).toBe(false);
});
