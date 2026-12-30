import { createHash, createHmac, randomBytes } from "node:crypto";
import { getConnInfo } from "@hono/node-server/conninfo";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";

/** Someone using the site. Neither code can be turned back into who or where they are. */
export interface Visitor {
  /** One browser or one account. Its cases belong to it. */
  id: string;
  /** They could do more by signing in. */
  guest?: boolean;
  /** Everyone behind the same internet address, today. Changes every day. */
  network: string;
}

const COOKIE = "visitor";
const YEAR = 365 * 24 * 60 * 60;
/** Only in memory, so codes made from addresses mean nothing after a restart. */
const salt = randomBytes(32);

const codeOf = (cookie: string) => createHash("sha256").update(cookie).digest("base64url");

/** The browser that is asking, if it has been here before. */
export function knownVisitor(c: Context): string | null {
  const cookie = getCookie(c, COOKIE);
  return cookie ? codeOf(cookie) : null;
}

/** The next time this browser asks, it is a new one. */
export const forgetBrowser = (c: Context): void => void deleteCookie(c, COOKIE, { path: "/" });

/** The browser that is asking. A new one is given a random number to be known by, and nothing else. */
export function visitorOf(c: Context): Visitor {
  let cookie = getCookie(c, COOKIE);
  if (!cookie || !/^[\w-]{43}$/.test(cookie)) {
    cookie = randomBytes(32).toString("base64url");
    setCookie(c, COOKIE, cookie, {
      httpOnly: true,
      sameSite: "Lax",
      path: "/",
      maxAge: YEAR,
      secure: c.req.header("x-forwarded-proto") === "https",
    });
  }
  const today = new Date().toISOString().slice(0, 10);
  const network = createHmac("sha256", salt)
    .update(`${today} ${addressOf(c)}`)
    .digest("base64url");
  return { id: codeOf(cookie), network };
}

/** Fly’s proxy writes the first of these itself, and adds to the end of the second. */
function addressOf(c: Context): string {
  const told = c.req.header("fly-client-ip") ?? c.req.header("x-forwarded-for")?.split(",").at(-1);
  if (told) return prefixOf(told.trim());
  try {
    return prefixOf(getConnInfo(c).remote.address ?? "unknown");
  } catch {
    return "unknown";
  }
}

/** One home gets a whole block of the newer, longer addresses, so those are cut to that block. */
function prefixOf(address: string): string {
  if (!address.includes(":") || address.includes(".")) return address;
  return address.split(":").slice(0, 4).join(":");
}
