import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";
import { createApp } from "./app.ts";

const folder = mkdtempSync(join(tmpdir(), "stunt-double-app-"));
const webDir = join(folder, "dist");
mkdirSync(join(webDir, "assets"), { recursive: true });
writeFileSync(join(webDir, "index.html"), "<h1>Home page</h1>");
writeFileSync(join(webDir, "assets/index-abc.js"), "1");
writeFileSync(join(folder, "private.txt"), "private");
afterAll(() => {
  rmSync(folder, { recursive: true, force: true });
});

test("says it is well, and which version it is", async () => {
  const res = await createApp({ release: "abc123" }).request("/healthz");
  expect(await res.json()).toEqual({ ok: true, release: "abc123" });
});

test("answers unknown paths with a plain error", async () => {
  const res = await createApp({ webDir }).request("/nope");
  expect(res.status).toBe(404);
  expect(await res.json()).toEqual({ error: "not_found" });
});

test("serves the web app, and lets browsers keep only what never changes", async () => {
  const app = createApp({ webDir });
  const page = await app.request("/");
  expect(await page.text()).toContain("Home page");
  expect(page.headers.get("cache-control")).toBe("no-cache");
  const script = await app.request("/assets/index-abc.js");
  expect(script.headers.get("cache-control")).toContain("immutable");
});

test("pages may run only our own scripts and may not be framed by another site", async () => {
  const policy = (await createApp({ webDir }).request("/")).headers.get("content-security-policy");
  expect(policy).toContain("default-src 'self'");
  expect(policy).toContain("frame-ancestors 'none'");
  expect(policy).not.toContain("unsafe");
});

test.each(["/../private.txt", "/%2e%2e/private.txt", "/..%2fprivate.txt", "/..%5cprivate.txt"])(
  "nothing outside the web app can be read: %s",
  async (path) => {
    const res = await createApp({ webDir }).request(path);
    expect(await res.text()).not.toContain("private");
  },
);
