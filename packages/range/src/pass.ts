import { createHmac, timingSafeEqual } from "node:crypto";

const LIFETIME_MS = 15 * 60_000;
const sign = (secret: string, expires: string) =>
  createHmac("sha256", secret).update(`training-range:${expires}`).digest("base64url");

/** A short-lived pass for one test run. Without it, every page says that it is only for training. */
export function issuePass(secret: string, now = Date.now()): string {
  const expires = String(now + LIFETIME_MS);
  return `${expires}.${sign(secret, expires)}`;
}

export function isValidPass(secret: string, pass: string | undefined, now = Date.now()): boolean {
  const [expires = "", signature = ""] = (pass ?? "").split(".");
  const expected = Buffer.from(sign(secret, expires));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false;
  return Number(expires) > now;
}
