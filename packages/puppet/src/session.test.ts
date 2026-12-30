import { mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { Observation, type PuppetEvent } from "@stunt-double/shared";
import { Session, type SessionOptions } from "./session.ts";

// Starting a real browser takes seconds on a busy laptop.
vi.setConfig({ testTimeout: 45_000 });

const pages: Record<string, string> = {
  "/": `<title>Parcel held</title><h1>Your parcel is held</h1><a href="/moved">Pay £1.99</a>`,
  "/form": `<form method="post" action="/sent">
    <label>Card number <input name="card" autocomplete="cc-number" maxlength="19" required></label>
    <label>Country <select name="country"><option>France</option><option>United Kingdom</option></select></label>
    <label><input type="checkbox" name="terms"> I agree</label>
    <button>Pay now</button></form>`,
  "/sent": `<h1>Thank you</h1>`,
  "/code": `<script>addEventListener('input', e => e.target.value && e.target.nextElementSibling?.focus())</script>
    <input aria-label="Digit 1" maxlength="1"><input maxlength="1"><input maxlength="1"><input maxlength="1">
    <button onclick="document.title = [...document.querySelectorAll('input')].map(i => i.value).join('')">Check</button>`,
  "/leak": `<input aria-label="Email" oninput="new Image().src='/pixel?e=' + encodeURIComponent(this.value)">`,
  "/tabs": `<a href="/form" target="_blank">Continue</a>`,
  "/dialog": `<button onclick="alert('Your computer is infected'); document.title='after'">Scan</button>`,
  "/download": `<a href="/support.exe">Install support app</a>`,
  "/tall": `<div style="height:1500px">Top</div><p>Bottom</p>`,
  "/covered": `<button>Pay</button><div style="position:fixed;inset:0;background:#fff8"></div>`,
  "/frame": `<iframe src="/form" width="600" height="400"></iframe>`,
  "/hang": `<button onclick="while(true);">Freeze</button>`,
  "/liar": `<button>Real</button><script>Array.from = () => { throw new Error('no') }</script>`,
};

let server: Server;
let base = "";
let session: Session;
const root = mkdtempSync(join(tmpdir(), "stunt-double-puppet-"));
const closing: Promise<void>[] = [];
const received: string[] = [];

const options = (): SessionOptions => ({
  dir: mkdtempSync(join(root, "visit-")),
  browser: process.env["PUPPET_BROWSER"] ?? "chromium",
  // GitHub's Linux machines do not allow Chromium to build its own sandbox.
  sandbox: process.env["CI"] === undefined,
  allowPrivate: true,
});

beforeAll(async () => {
  server = createServer((req: IncomingMessage, res) => {
    received.push(`${req.method} ${req.url}`);
    if (req.url === "/moved") return void res.writeHead(302, { location: "/form" }).end();
    if (req.url === "/support.exe") {
      const headers = { "content-disposition": 'attachment; filename="support.exe"' };
      res.writeHead(200, headers).write("MZ not ");
      // Still on its way when the visit ends.
      return void setTimeout(() => res.end("really a program"), 2500);
    }
    const page = pages[(req.url ?? "").split("?")[0] ?? ""];
    res.writeHead(page ? 200 : 404, { "content-type": "text/html; charset=utf-8" });
    res.end(`<meta name="viewport" content="width=device-width">${page ?? ""}`);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
beforeEach(() => {
  start();
});
// Closing a browser is slow on some computers, so every test hands that over and moves on.
afterEach(() => {
  closing.push(session.close());
});
afterAll(async () => {
  await Promise.all(closing);
  server.closeAllConnections();
  server.close();
  try {
    rmSync(root, { recursive: true, force: true });
  } catch {
    // Windows keeps a video locked for a moment after its browser closes. It is only a temp folder.
  }
}, 60_000);

function start(changes: Partial<SessionOptions> = {}): SessionOptions {
  const chosen = { ...options(), ...changes };
  session = new Session(chosen);
  return chosen;
}

const open = async (path: string, device: "phone" | "desktop" = "phone") =>
  session.visit({ url: base + path, device, locale: "en-GB", timezone: "Europe/London" });
const find = (seen: Observation, label: string) => {
  const element = seen.elements.find((e) => e.label.includes(label));
  if (!element) throw new Error(`No "${label}" among ${seen.elements.map((e) => e.label).join()}`);
  return element;
};
const events = (seen: Observation, type: PuppetEvent["type"]) =>
  seen.events.filter((e) => e.type === type);

test("opens a page, follows a link through a redirect, and films it", async () => {
  const { dir } = start();
  const first = await open("/");
  expect(Observation.parse(first)).toMatchObject({ title: "Parcel held", problem: null, tabs: 1 });
  expect(first.text).toContain("Your parcel is held");
  expect(
    Buffer.from(first.screenshot ?? "", "base64")
      .subarray(0, 2)
      .toString("hex"),
  ).toBe("ffd8");

  const second = await session.act({ do: "click", ref: find(first, "Pay").ref });
  expect(second.url).toBe(`${base}/form`);
  expect(find(first, "Pay")).toMatchObject({ leadsTo: `${base}/moved`, frame: null });
  expect(events(second, "redirect")).toMatchObject([{ from: `${base}/moved`, to: `${base}/form` }]);
  expect(events(second, "page")).toMatchObject([{ url: `${base}/form`, status: 200 }]);

  const back = await session.act({ do: "back" });
  expect(back.title).toBe("Parcel held");

  const { recordings } = await session.finish();
  expect(recordings).toHaveLength(1);
  expect(statSync(join(dir, recordings[0]!.file)).size).toBeGreaterThan(1000);
});

test("fills in a form and records which fields were sent, never the values", async () => {
  let seen = await open("/form", "desktop");
  expect(find(seen, "Card number")).toMatchObject({
    role: "field",
    autocomplete: "cc-number",
    maxLength: 19,
    required: true,
    filled: false,
  });
  expect(find(seen, "Country").options).toEqual(["France", "United Kingdom"]);
  const card = find(seen, "Card number").ref;
  seen = await session.act({ do: "type", ref: card, text: "4111111111111111" });
  expect(find(seen, "Card number").filled).toBe(true);
  seen = await session.act({
    do: "select",
    ref: find(seen, "Country").ref,
    option: "United Kingdom",
  });
  seen = await session.act({ do: "click", ref: find(seen, "I agree").ref });
  expect(find(seen, "I agree").filled).toBe(true);
  seen = await session.act({ do: "click", ref: find(seen, "Pay now").ref });
  expect(seen.text).toContain("Thank you");
  expect(events(seen, "sent")).toMatchObject([
    { to: `${base}/sent`, method: "POST", fields: ["card", "country", "terms"] },
  ]);
  expect(JSON.stringify(seen.events)).not.toContain("4111");
});

test("types through a code split across several boxes", async () => {
  let seen = await open("/code");
  seen = await session.act({ do: "type", ref: find(seen, "Digit 1").ref, text: "0000" });
  seen = await session.act({ do: "click", ref: find(seen, "Check").ref });
  expect(seen.title).toBe("0000");
});

test("notices what was typed leaving before anything is submitted", async () => {
  const seen = await open("/leak");
  const after = await session.act({
    do: "type",
    ref: find(seen, "Email").ref,
    text: "june@example.com",
  });
  expect(events(after, "sent")).toMatchObject([{ method: "GET", fields: ["e"] }]);
});

test("follows new tabs and sees inside frames", async () => {
  let seen = await open("/tabs");
  seen = await session.act({ do: "click", ref: find(seen, "Continue").ref });
  expect(seen).toMatchObject({ tabs: 2, url: `${base}/form` });
  expect(events(seen, "new_tab")).toHaveLength(1);
  closing.push(session.close());

  start();
  seen = await open("/frame");
  expect(find(seen, "Card number")).toMatchObject({
    frame: `${base}/form`,
    leadsTo: null,
    box: null,
  });
  seen = await session.act({ do: "type", ref: find(seen, "Card number").ref, text: "4111" });
  expect(find(seen, "Card number").filled).toBe(true);
});

test("records pop-up messages and downloads without opening them", async () => {
  let seen = await open("/dialog");
  seen = await session.act({ do: "click", ref: find(seen, "Scan").ref });
  expect(events(seen, "dialog")).toMatchObject([{ message: "Your computer is infected" }]);
  expect(seen.title).toBe("after");
  closing.push(session.close());

  const { dir } = start();
  seen = await open("/download");
  await session.act({ do: "click", ref: find(seen, "Install").ref });
  const { events: all } = await session.finish();
  expect(all.filter((e) => e.type === "download")).toMatchObject([
    { name: "support.exe", bytes: 23, sha256: expect.stringMatching(/^[0-9a-f]{64}$/) as string },
  ]);
  expect(readdirSync(dir).filter((name) => !name.endsWith(".webm"))).toEqual([]);
});

test("scrolls, and says so when something cannot be done", async () => {
  let seen = await open("/tall");
  expect(seen.canScrollDown).toBe(true);
  for (let i = 0; i < 2; i++) seen = await session.act({ do: "scroll", direction: "down" });
  expect(seen.canScrollDown).toBe(false);
  expect((await session.act({ do: "click", ref: "e99" })).problem).toMatch(/not on this page/);
  closing.push(session.close());

  start();
  seen = await open("/covered");
  seen = await session.act({ do: "click", ref: find(seen, "Pay").ref });
  expect(seen.problem).toMatch(/covering/);
});

test("survives pages that freeze or tamper with the browser's own functions", async () => {
  let seen = await open("/liar");
  expect(seen.elements).toEqual([]);
  closing.push(session.close());

  start();
  seen = await open("/hang");
  seen = await session.act({ do: "click", ref: find(seen, "Freeze").ref });
  expect(seen).toMatchObject({ screenshot: null, elements: [] });
  expect((await session.finish()).at).toBeGreaterThan(0);
});

test("a page cannot reach the puppet, or anything else on a private address", async () => {
  start({ allowPrivate: false });
  const seen = await session.visit({
    url: `${base}/private`,
    device: "phone",
    locale: "en-GB",
    timezone: "Europe/London",
  });
  expect(received).not.toContain("GET /private");
  expect(seen.text).not.toContain("parcel");
  expect(events(seen, "refused_connection")).toMatchObject([{ host: "127.0.0.1" }]);
});
