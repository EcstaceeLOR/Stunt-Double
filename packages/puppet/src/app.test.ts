import { expect, test } from "vitest";
import { createPuppet } from "./app.ts";

test("reports that it is ready", async () => {
  const res = await createPuppet().request("/healthz");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
});
