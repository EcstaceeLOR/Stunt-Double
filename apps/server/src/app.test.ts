import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SharedVisit } from "@stunt-double/shared";
import { Hono } from "hono";
import { afterAll, expect, test } from "vitest";
import { createApp } from "./app.ts";

const folder = mkdtempSync(join(tmpdir(), "stunt-double-app-"));
const webDir = join(folder, "dist");
mkdirSync(join(webDir, "assets"), { recursive: true });
writeFileSync(join(webDir, "index.html"), "<head></head><h1>Home page</h1>");
writeFileSync(join(webDir, "assets/index-abc.js"), "1");
writeFileSync(join(folder, "private.txt"), "private");
afterAll(() => {
  rmSync(folder, { recursive: true, force: true });
});

test("says it is well, and which version it is", async () => {
  const res = await createApp({ release: "abc123" }).request("/healthz");
  expect(await res.json()).toEqual({ ok: true, release: "abc123", active: 0 });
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

test("a chat app gets a preview, and search engines are kept out of visits", async () => {
  const shared: SharedVisit = {
    createdAt: 1,
    address: "par•••.top",
    practice: false,
    runs: [],
    signals: [],
    verdict: {
      outcome: "scam",
      headline: 'It wanted "<b>your card</b>".',
      claims: [],
      turningPoint: null,
      createdAt: 1,
    },
  };
  const api = new Hono();
  api.get("/shared/good", (c) => c.json(shared));
  const app = createApp({ webDir, api });
  const page = await app.request("https://stunt.example/s/good");
  const html = await page.text();
  expect(page.headers.get("x-robots-tag")).toContain("noindex");
  expect(html).toContain('og:title" content="This is a scam: par•••.top"');
  expect(html).toContain("&lt;b&gt;your card&lt;/b&gt;");
  expect(html).toContain('og:image" content="https://stunt.example/share/scam.jpg"');
  expect(await (await app.request("/s/old")).text()).toContain("share/home.jpg");
  expect((await app.request("/visits")).headers.get("x-robots-tag")).toContain("noindex");
  expect((await app.request("/")).headers.get("x-robots-tag")).toBeNull();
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
