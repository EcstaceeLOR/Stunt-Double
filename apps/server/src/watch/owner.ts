import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { type Context, Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import type { Watch } from "./watch.ts";

const COOKIE = "owner";
const MONTH = 30 * 24 * 60 * 60;

const hash = (text: string) => createHash("sha256").update(text).digest();

/** The key that opens the owner’s page. Made once, and only ever kept in this file. */
export function ownerKey(file: string): string {
  try {
    writeFileSync(file, randomBytes(32).toString("base64url"), { flag: "wx", mode: 0o600 });
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code === "ENOENT") {
      mkdirSync(dirname(file), { recursive: true });
      return ownerKey(file);
    }
    if (code !== "EEXIST") throw error;
  }
  return readFileSync(file, "utf8").trim();
}

/** What whoever runs the server can see and do. Everyone else is told that they need the key. */
export function createOwnerApi({ key, watch }: { key: string; watch: Watch }): Hono {
  const api = new Hono();
  // The cookie is made from the key but can’t be turned back into it.
  const pass = hash(`cookie ${key}`).toString("base64url");
  const matches = (given: string | undefined, wanted: string) =>
    timingSafeEqual(hash(given ?? ""), hash(wanted));
  const isOwner = (c: Context) => matches(getCookie(c, COOKIE), pass);

  api.post("/enter", async (c) => {
    const given = z.object({ key: z.string() }).safeParse(await c.req.json().catch(() => null));
    if (!given.success || !matches(given.data.key.trim(), key))
      return c.json({ error: "wrong_key" }, 403);
    setCookie(c, COOKIE, pass, {
      httpOnly: true,
      sameSite: "Strict",
      path: "/api/owner",
      maxAge: MONTH,
      secure: c.req.header("x-forwarded-proto") === "https",
    });
    return c.json(watch.overview());
  });

  api.use(async (c, next) => {
    if (!isOwner(c)) return c.json({ error: "not_the_owner" }, 401);
    await next();
  });
  api.get("/", (c) => c.json(watch.overview()));
  api.post("/pause", async (c) => {
    const wanted = z
      .strictObject({ paused: z.boolean() })
      .safeParse(await c.req.json().catch(() => null));
    if (!wanted.success) return c.json({ error: "invalid_request" }, 400);
    watch.pause(wanted.data.paused);
    return c.json(watch.overview());
  });
  return api;
}
