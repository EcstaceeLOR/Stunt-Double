import { Hono } from "hono";

/** The HTTP service that runs on a Double and drives its browser. */
export function createPuppet(): Hono {
  const app = new Hono();
  app.get("/healthz", (c) => c.json({ ok: true }));
  return app;
}
