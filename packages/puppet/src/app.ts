import { createHash, timingSafeEqual } from "node:crypto";
import { createReadStream } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import {
  Observation,
  PuppetAction,
  Recording,
  RUN_SECRET_HEADER,
  VisitRequest,
  VisitSummary,
} from "@stunt-double/shared";
import { practiceSite } from "@stunt-double/shared/practice";
import { openPractice, type Practice } from "./practice.ts";
import { Session, type SessionOptions } from "./session.ts";

const Claim = z.strictObject({ secret: z.string().min(32).max(200) });
const digest = (text: string) => createHash("sha256").update(text).digest();

/**
 * The HTTP service that runs on a Double and drives its browser. The first caller claims it with a
 * one-run secret, before any browser exists, and every later request must carry that secret.
 */
export function createPuppet(
  options: SessionOptions & {
    /** Called once, when Home has claimed this Double and a visit is about to start. */
    onClaimed?: () => void;
  },
): Hono {
  const app = new Hono();
  let secret: Buffer | undefined;
  let session: Session | undefined;
  let practice: Practice | undefined;
  let summary: VisitSummary | undefined;
  let busy = false;
  const seenBy = (seen: Observation) =>
    Observation.parse(practice ? practice.disguise(seen) : seen);

  // Home is not a browser. Anything that looks like one is a web page trying its luck.
  app.use(async (c, next) => {
    const fromBrowser = Object.keys(c.req.header()).some(
      (name) => name === "origin" || name.startsWith("sec-fetch-"),
    );
    if (fromBrowser) return c.json({ error: "forbidden" }, 403);
    await next();
  });
  app.use(bodyLimit({ maxSize: 64 * 1024, onError: (c) => c.json({ error: "too_large" }, 413) }));

  app.get("/healthz", (c) => c.json({ ok: true, claimed: secret !== undefined }));

  app.post("/claim", async (c) => {
    const claim = Claim.safeParse(await c.req.json().catch(() => null));
    if (!claim.success) return c.json({ error: "invalid_request" }, 400);
    if (secret) return c.json({ error: "already_claimed" }, 409);
    secret = digest(claim.data.secret);
    options.onClaimed?.();
    return c.json({ ok: true });
  });

  app.use(async (c, next) => {
    const given = digest(c.req.header(RUN_SECRET_HEADER) ?? "");
    if (!secret || !timingSafeEqual(secret, given)) return c.json({ error: "forbidden" }, 403);
    await next();
  });

  /** One thing at a time: a browser given two orders at once would do neither properly. */
  const exclusively = async <T>(work: () => Promise<T>): Promise<T | null> => {
    if (busy) return null;
    busy = true;
    try {
      return await work();
    } finally {
      busy = false;
    }
  };

  app.post("/visit", async (c) => {
    const request = VisitRequest.safeParse(await c.req.json().catch(() => null));
    if (!request.success) return c.json({ error: "invalid_request" }, 400);
    if (session) return c.json({ error: "already_visiting" }, 409);
    let { url } = request.data;
    const seen = await exclusively(async () => {
      if (practiceSite(url)) {
        practice = await openPractice();
        url = practice.inside(url);
      }
      session = new Session({ ...options, ...(practice ? { only: practice.only } : {}) });
      return session.visit({ ...request.data, url });
    });
    return seen ? c.json(seenBy(seen)) : c.json({ error: "busy" }, 409);
  });

  app.post("/act", async (c) => {
    const action = PuppetAction.safeParse(await c.req.json().catch(() => null));
    if (!action.success) return c.json({ error: "invalid_request" }, 400);
    const current = session;
    if (!current || summary) return c.json({ error: "not_visiting" }, 409);
    const seen = await exclusively(() => current.act(action.data));
    return seen ? c.json(seenBy(seen)) : c.json({ error: "busy" }, 409);
  });

  app.post("/finish", async (c) => {
    if (summary) return c.json(summary);
    const current = session;
    if (!current) return c.json({ error: "not_visiting" }, 409);
    const ended = await current.finish();
    summary = VisitSummary.parse(practice ? practice.disguise(ended) : ended);
    return c.json(summary);
  });

  app.get("/recordings/:file", (c) => {
    const file = Recording.shape.file.safeParse(c.req.param("file"));
    if (!file.success || !summary?.recordings.some((r) => r.file === file.data))
      return c.json({ error: "not_found" }, 404);
    const stream = createReadStream(join(options.dir, file.data));
    return c.body(Readable.toWeb(stream) as ReadableStream, 200, { "content-type": "video/webm" });
  });

  app.notFound((c) => c.json({ error: "not_found" }, 404));
  app.onError((_error, c) => c.json({ error: "internal_error" }, 500));
  return app;
}
