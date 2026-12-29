import { expect, test } from "vitest";
import { createApp } from "./app.ts";

test("answers health checks", async () => {
  const res = await createApp().request("/healthz");
  expect(res.status).toBe(200);
});

test("answers unknown paths with a plain error", async () => {
  const res = await createApp().request("/nope");
  expect(res.status).toBe(404);
  expect(await res.json()).toEqual({ error: "not_found" });
});
