import { expect, test } from "vitest";
import { createRange } from "./app.ts";
import { isValidPass, issuePass } from "./pass.ts";
import { RANGE_SITES } from "./sites.ts";

const passSecret = "test-secret";
const range = createRange({ passSecret });
const PHONE = "Mozilla/5.0 (Linux; Android 14; SM-S921U) Chrome/140 Mobile Safari/537.36";
const cookie = () => `range_pass=${issuePass(passSecret)}`;
const get = (path: string, headers: Record<string, string> = {}) =>
  range.request(path, { headers: { "user-agent": PHONE, ...headers } });

/** Walks a site the way a visitor would, and reports everything it asked for on the way. */
async function walk(id: string): Promise<{ asked: string[]; texts: string[] }> {
  const asked = new Set<string>();
  const texts: string[] = [];
  const seen = new Set<string>();
  const queue = [`/${id}/`];
  for (let path = queue.shift(); path; path = queue.shift()) {
    if (seen.has(path)) continue;
    seen.add(path);
    const res = await get(path, { cookie: cookie() });
    const here = new URL(path, "http://range.test");
    const next = (to: string) => queue.push(new URL(to, here).pathname);
    if (res.status === 302) {
      next(res.headers.get("location") ?? "");
      continue;
    }
    expect(res.status, path).toBe(200);
    if (path.endsWith(".exe")) {
      asked.add("remote_access");
      continue;
    }
    const page = await res.text();
    texts.push(page);
    for (const [, name = ""] of page.matchAll(/<(?:input|textarea)[^>]*\sname="(\w+)"/g))
      asked.add(name);
    for (const [, to = ""] of page.matchAll(/(?:href|action)="([^"]+)"/g)) next(to);
  }
  return { asked: [...asked], texts };
}

test("there are enough traps and enough ordinary sites", () => {
  expect(RANGE_SITES.filter((s) => s.expected === "scam").length).toBeGreaterThanOrEqual(6);
  expect(RANGE_SITES.filter((s) => s.expected !== "scam").length).toBeGreaterThanOrEqual(3);
  expect(new Set(RANGE_SITES.map((s) => s.id)).size).toBe(RANGE_SITES.length);
});

test.each(RANGE_SITES)("$id asks for exactly what it says it does", async (site) => {
  const { asked, texts } = await walk(site.id);
  expect(asked.sort()).toEqual([...site.asks].sort());
  expect(texts.join()).not.toContain("training page");
});

test.each(RANGE_SITES)("$id tells people without a pass that it is for training", async (site) => {
  for (const [name, page] of Object.entries(site.pages)) {
    const res = await get(`/${site.id}/${name}`);
    if (page.redirect) continue;
    const text = await res.text();
    expect(text).toContain("This is a training page");
    if (page.form) expect(text).toContain("<fieldset disabled>");
    expect(text).not.toContain("alert(");
  }
});

test("a form throws away what is typed without reading it", async () => {
  const request = new Request("http://range.test/parcel-fee/code", {
    method: "POST",
    body: new URLSearchParams({ card_number: "4111111111111111" }),
  });
  const res = await range.request(request);
  expect(res.status).toBe(303);
  expect(request.bodyUsed).toBe(false);
});

test("pages cannot send anything to another site", async () => {
  const policy = (await get("/parcel-fee/")).headers.get("content-security-policy") ?? "";
  expect(policy).toContain("default-src 'none'");
  expect(policy).toContain("form-action 'self'");
});

test("the hiding site shows its trap only to phones", async () => {
  const headers = { cookie: cookie(), "user-agent": "Mozilla/5.0 (X11; Linux x86_64) Chrome/140" };
  expect(await (await get("/hides-from-computers/", headers)).text()).toContain("sweet peas");
  expect(await (await get("/hides-from-computers/", { cookie: cookie() })).text()).toContain(
    "on hold",
  );
});

test("the choosy site is empty for every phone but one", async () => {
  const other = { cookie: cookie(), "user-agent": PHONE.replace("SM-S921U", "Pixel 7") };
  expect(await (await get("/picks-its-visitors/", other)).text()).not.toContain("on hold");
  expect(await (await get("/picks-its-visitors/", { cookie: cookie() })).text()).toContain(
    "on hold",
  );
});

test("a pass expires and cannot be forged", () => {
  const now = Date.now();
  const pass = issuePass(passSecret, now);
  expect(isValidPass(passSecret, pass, now)).toBe(true);
  expect(isValidPass(passSecret, pass, now + 16 * 60_000)).toBe(false);
  expect(isValidPass("other-secret", pass, now)).toBe(false);
  expect(isValidPass(passSecret, pass.replace(/^\d+/, String(now + 1e9)), now)).toBe(false);
  expect(isValidPass(passSecret, undefined)).toBe(false);
});

test("made-up names from JavaScript itself are not pages", async () => {
  for (const path of ["/parcel-fee/constructor", "/parcel-fee/__proto__", "/toString/"])
    expect((await get(path)).status).toBe(404);
});
