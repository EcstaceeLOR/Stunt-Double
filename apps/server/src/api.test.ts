import { CaseView, Clip, MyVisits, Share, SharedVisit } from "@stunt-double/shared";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Hono } from "hono";
import { afterEach, beforeEach, expect, test } from "vitest";
import { z } from "zod";
import { createApi } from "./api.ts";
import { Gate, LIMITS } from "./limits/gate.ts";
import { createLog } from "./log.ts";
import { CaseFeed } from "./runs/case-feed.ts";
import { RunQueue } from "./runs/run-queue.ts";
import { ShareStore } from "./sharing/share-store.ts";
import { CaseStore } from "./store/case-store.ts";
import { EvidenceFiles } from "./store/evidence-files.ts";
import { newCaseId } from "./store/ids.ts";
import { openDatabase } from "./store/database.ts";
import { Voices } from "./voice/voices.ts";

let api: Hono;
let store: CaseStore;
let feed: CaseFeed;
/** Ends the visit that is going on. */
let finishVisit: () => void;
let dir: string;
let files: EvidenceFiles;
let pictures: Uint8Array[];
let spoken: string[];
let spent: number;
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  const db = openDatabase(":memory:");
  store = new CaseStore(db);
  pictures = [];
  spoken = [];
  spent = 0;
  feed = new CaseFeed();
  dir = mkdtempSync(join(tmpdir(), "stunt-double-api-"));
  files = new EvidenceFiles(dir);
  const queue = new RunQueue({
    store,
    atOnce: 1,
    changed: feed.changed,
    log: createLog("error", () => undefined),
    run: async (id) => {
      store.moveCase(id, "running");
      feed.changed(id);
      await new Promise<void>((resolve) => (finishVisit = resolve));
      store.moveCase(id, "failed", "It broke");
      feed.changed(id);
    },
  });
  api = createApi({
    store,
    files,
    queue,
    feed,
    gate: new Gate({
      store,
      spentToday: () => spent,
      dailyBudgetUsd: 4,
      pauseFile: join(dir, "paused"),
    }),
    keepDays: 30,
    shares: new ShareStore(db),
    voices: new Voices({
      store,
      files,
      speak: (line) => {
        spoken.push(line);
        return Promise.resolve(new Uint8Array([0xff, 0xfb]));
      },
      log: createLog("error", () => undefined),
    }),
    log: createLog("error", () => undefined),
    readPicture: (jpeg) => {
      pictures.push(jpeg);
      return Promise.resolve("Pay at parcel-fee.top");
    },
  });
});

/** A browser that has been here before, at a home address of its own. */
const browser = (n: number, address = `203.0.113.${n}`) => ({
  cookie: `visitor=${String(n).padStart(43, "x")}`,
  "fly-client-ip": address,
});
const get = (path: string, headers: Record<string, string> = browser(1)) =>
  api.request(path, { headers });
const post = (path: string, body?: object, headers: Record<string, string> = {}) =>
  api.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", ...browser(1), ...headers },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
const submit = async (url: string, n = 1) =>
  CaseView.parse(await (await post("/cases", { text: `Pay now: ${url}` }, browser(n))).json());

test("an ordinary link starts at once, and the next one waits its turn", async () => {
  const first = await submit("https://parcel-redelivery.top/pay");
  expect(first).toMatchObject({ status: "running", ahead: null, runs: [], verdict: null });
  const second = await submit("https://parcel-redelivery.top/pay", 2);
  expect(second).toMatchObject({ status: "queued", ahead: 1 });
});

test("something that is not a web link is refused in plain words", async () => {
  const reply = await post("/cases", { text: "http://192.168.0.1/" });
  expect(reply.status).toBe(422);
  expect(await reply.json()).toMatchObject({ error: "private_address" });
  expect((await post("/cases", { link: "https://a.example" })).status).toBe(400);
  const none = await post("/cases", { text: "Hi mum, new number" });
  expect(await none.json()).toMatchObject({ error: "no_link" });
});

test("a message with two links asks which one, and only takes one of those", async () => {
  const text = "Pay at https://parcel-redelivery.top/pay or read https://parcel-help.top/faq";
  const links = ["https://parcel-redelivery.top/pay", "https://parcel-help.top/faq"];
  expect(await (await post("/cases", { text })).json()).toEqual({ choose: links });
  const picked = CaseView.parse(await (await post("/cases", { text, link: links[1] })).json());
  expect(picked.url).toBe(links[1]);
  expect((await post("/cases", { text, link: "https://elsewhere.top/" })).status).toBe(400);
});

test("a link that could do something by being opened waits for the person to agree", async () => {
  const asked = await submit("https://shop-login.top/reset-password?token=8f3k2j5h6g7d8s9a0");
  expect(asked.status).toBe("awaiting_confirmation");
  const agreed = CaseView.parse(await (await post(`/cases/${asked.id}/confirm`)).json());
  expect(agreed.status).toBe("running");
});

test("the message is not part of what a page can see", async () => {
  const { id } = await submit("https://parcel-redelivery.top/pay");
  expect(await (await get(`/cases/${id}`)).text()).not.toContain("Pay now");
});

test("other people’s cases cannot be guessed, and other websites cannot act on them", async () => {
  expect((await get(`/cases/${newCaseId()}`)).status).toBe(404);
  expect((await get("/cases/1")).status).toBe(404);
  const { id } = await submit("https://parcel-redelivery.top/pay");
  const elsewhere = { "sec-fetch-site": "cross-site" };
  expect((await post(`/cases/${id}/cancel`, undefined, elsewhere)).status).toBe(403);
});

test("the live page gets the present state first, then each change, then ends", async () => {
  const { id } = await submit("https://parcel-redelivery.top/pay");
  const live = await get(`/cases/${id}/live`);
  expect(live.headers.get("content-type")).toContain("text/event-stream");
  setTimeout(finishVisit, 20);
  const seen = (await live.text())
    .split("\n")
    .filter((line) => line.startsWith("data: "))
    .map((line) => CaseView.parse(JSON.parse(line.slice(6))).status);
  expect(seen).toEqual(["running", "failed"]);
});

test("pictures and videos can be fetched in parts, but only as part of their own case", async () => {
  const { id } = await submit("https://parcel-redelivery.top/pay");
  const run = store.startRun(id, { name: "d", templateVersion: "v", persona: null });
  const keep = async (kind: "video" | "page_text", text: string) =>
    store.addEvidence({
      runId: run.id,
      stepId: null,
      kind,
      at: 0,
      mediaType: kind === "video" ? "video/webm" : "application/json",
      ...(await files.put(Buffer.from(text))),
    });
  const video = await keep("video", "0123456789");
  const words = await keep("page_text", "{}");
  const ask = (path: string, range?: string, n = 1) =>
    get(path, { ...browser(n), ...(range ? { range } : {}) });
  const path = `/cases/${id}/media/${video.id}`;

  expect(await (await ask(path)).text()).toBe("0123456789");
  const part = await ask(path, "bytes=2-4");
  expect([part.status, part.headers.get("content-range"), await part.text()]).toEqual([
    206,
    "bytes 2-4/10",
    "234",
  ]);
  expect(await (await ask(path, "bytes=7-")).text()).toBe("789");
  expect((await ask(path, "bytes=90-")).status).toBe(416);

  const other = await submit("https://parcel-redelivery.top/pay", 2);
  expect((await ask(`/cases/${other.id}/media/${video.id}`, undefined, 2)).status).toBe(404);
  expect((await ask(`/cases/${id}/media/${words.id}`)).status).toBe(404);
});

test("a picture is passed on without the notes a camera puts in it", async () => {
  const part = (marker: number, text: string) =>
    Buffer.concat([Buffer.from([0xff, marker, 0, text.length + 2]), Buffer.from(text)]);
  const start = Buffer.from([0xff, 0xd8]);
  const rest = Buffer.concat([part(0xdb, "table"), Buffer.from([0xff, 0xda, 0, 2, 1, 2, 3])]);
  const read = (body: Uint8Array) =>
    api.request("/pictures/read", { method: "POST", body: new Uint8Array(body) });

  const reply = await read(Buffer.concat([start, part(0xe1, "Exif: 51.5N 0.1W"), rest]));
  expect(await reply.json()).toEqual({ text: "Pay at parcel-fee.top" });
  expect(Buffer.from(pictures[0] ?? [])).toEqual(Buffer.concat([start, rest]));
  expect((await read(Buffer.from("<svg onload=alert(1)>"))).status).toBe(415);
  expect((await read(Buffer.concat([start, Buffer.alloc(3072 * 1024)]))).status).toBe(413);
  expect(pictures).toHaveLength(1);
});

const visit = async (n: number, more: { url?: string; address?: string } = {}) =>
  await post(
    "/cases",
    { text: more.url ?? `https://parcel-${n}.top/pay` },
    browser(n, more.address),
  );

test("one browser has one visit at a time, even when it asks fifty times at once", async () => {
  const replies = await Promise.all(Array.from({ length: 50 }, () => visit(1)));
  expect(replies.filter(({ status }) => status === 201)).toHaveLength(1);
  const { id } = store.casesByStatus("running")[0]!;
  expect(await replies.at(-1)!.json()).toMatchObject({ error: "one_at_a_time", case: id });
});

test("a crowd at one address, or all at one site, is held back", async () => {
  const many = (count: number, more: (n: number) => Parameters<typeof visit>[1]) =>
    Promise.all(Array.from({ length: count }, (_, n) => visit(n, more(n))));
  const settle = () => {
    for (const { id } of store.casesByStatus("queued")) store.moveCase(id, "cancelled");
  };
  const sameSite = await many(20, () => ({ url: "https://shop.parcel-redelivery.top/a" }));
  expect(sameSite.filter(({ status }) => status === 201)).toHaveLength(LIMITS.sitePerHour);
  settle();
  let started = 0;
  for (let round = 0; round < 4; round++) {
    const from = round * 10 + 100;
    const replies = await many(10, (n) => ({
      url: `https://parcel-${from + n}.top/`,
      address: "198.51.100.7",
    }));
    started += replies.filter(({ status }) => status === 201).length;
    settle();
  }
  expect(started).toBe(LIMITS.networkPerHour);
});

test("once the day’s money is spent, real links wait for tomorrow and practice goes on", async () => {
  spent = 4;
  const real = await visit(1);
  expect(real.status).toBe(503);
  expect(await real.json()).toMatchObject({ error: "budget_spent" });
  expect(store.casesByStatus("running")).toEqual([]);
  expect((await visit(1, { url: "https://parcel-fee.example.com/" })).status).toBe(201);
});

test("the owner can stop everything", async () => {
  writeFileSync(join(dir, "paused"), "");
  expect(await (await visit(1)).json()).toMatchObject({ error: "paused" });
});

test("a new browser is known by a random number and nothing about it is written down", async () => {
  const reply = await post(
    "/cases",
    { text: "https://parcel.top/" },
    { "fly-client-ip": "203.0.113.9", cookie: "" },
  );
  const cookie = reply.headers.get("set-cookie") ?? "";
  expect(cookie).toMatch(/^visitor=[\w-]{43}; .*HttpOnly; SameSite=Lax/);
  const { id } = store.casesByStatus("running")[0]!;
  const kept = JSON.stringify(store.getCase(id));
  expect(kept).not.toContain("203.0.113.9");
  expect(kept).not.toContain(cookie.slice(8, 51));
});

test("only the browser that started a visit can list, take or delete it", async () => {
  const { id } = (await (await visit(1)).json()) as CaseView;
  const ask = (method: string, path: string, n: number) =>
    api.request(path, { method, headers: browser(n) });
  const list = async (n: number) =>
    MyVisits.parse(await (await ask("GET", "/visits", n)).json()).visits;

  expect(await list(1)).toMatchObject([{ id, host: "parcel-1.top", status: "running" }]);
  expect(await list(2)).toEqual([]);
  expect((await ask("GET", `/cases/${id}`, 2)).status).toBe(404);
  expect((await ask("GET", `/cases/${id}/shared`, 2)).status).toBe(404);
  expect((await ask("GET", `/cases/${id}/download`, 2)).status).toBe(404);
  expect((await ask("DELETE", `/cases/${id}`, 2)).status).toBe(404);
  // A visit that is going on has a Double that still has to be destroyed.
  expect((await ask("DELETE", `/cases/${id}`, 1)).status).toBe(409);
  finishVisit();
  await expect.poll(() => store.getCase(id).status).toBe("failed");

  const zip = await ask("GET", `/cases/${id}/download`, 1);
  expect(zip.headers.get("content-type")).toBe("application/zip");
  expect(await zip.text()).toContain("https://parcel-1.top/pay");
  expect((await ask("DELETE", "/visits", 2)).status).toBe(204);
  expect(await list(1)).toHaveLength(1);
  expect((await ask("DELETE", `/cases/${id}`, 1)).status).toBe(204);
  expect((await ask("GET", `/cases/${id}`, 1)).status).toBe(404);
});

test("a share link shows the film without the way there, until it is switched off", async () => {
  const { id } = (await (await visit(1)).json()) as CaseView;
  const run = store.startRun(id, { name: "d", templateVersion: "v", persona: null });
  const step = store.addStep({
    runId: run.id,
    at: 5,
    note: "Followed parcel-1.top/pay",
    action: "click",
    pageUrl: "https://parcel-1.top/pay?to=ada",
    pageTitle: "Pay at www.parcel-1.top",
    requested: ["card_number"],
    handedOver: ["card_number"],
    speaksToAi: false,
    blockedBy: null,
    target: { label: "HTTPS://PARCEL-1.TOP", box: null, typed: "4111111111111111" },
  });
  const picture = store.addEvidence({
    runId: run.id,
    stepId: step.id,
    kind: "screenshot",
    at: 5,
    mediaType: "image/jpeg",
    ...(await files.put(Buffer.from("a picture"))),
  });
  const share = (days: number, n = 1) => post(`/cases/${id}/share`, { days }, browser(n));
  expect((await share(7)).status).toBe(409);
  store.saveVerdict({
    caseId: id,
    outcome: "scam",
    headline: "parcel-1.top was after your card.",
    claims: [{ text: "It’s at parcel-1.top, not royalmail.com.", evidence: [step.id] }],
    turningPoint: step.id,
  });
  expect((await share(7, 2)).status).toBe(404);
  expect((await share(365)).status).toBe(400);

  const made = Share.parse(await (await share(7)).json());
  const stranger = browser(2);
  const seen = await (await get(`/shared/${made.id}`, stranger)).text();
  expect(SharedVisit.parse(JSON.parse(seen)).address).toBe("par•••.top");
  expect(seen).not.toMatch(/parcel-1|royalmail|Pay now|case_/i);
  const media = `/shared/${made.id}/media/${picture.id}`;
  const shown = await get(media, stranger);
  expect([await shown.text(), shown.headers.get("cache-control")]).toEqual([
    "a picture",
    "no-store",
  ]);

  // The voice says nothing the page doesn’t show, and only for those who may see it.
  const clips = z.array(Clip).parse(await (await get(`/shared/${made.id}/voice`, stranger)).json());
  expect(clips.map(({ said }) => said)).toEqual(spoken);
  expect(spoken.join()).toContain("that site was after your card");
  expect(spoken.join()).not.toMatch(/parcel-1/i);
  const clip = await get(`/shared/${made.id}/media/${clips[0]?.id ?? ""}`, stranger);
  expect(clip.headers.get("content-type")).toBe("audio/mpeg");
  expect((await get(`/cases/${id}/voice`, stranger)).status).toBe(404);
  expect(await (await get(`/cases/${id}/voice`)).json()).toEqual(clips);
  expect(spoken).toHaveLength(1);

  // A new link replaces the old one, and switching it off stops the pictures too.
  const next = Share.parse(await (await share(1)).json());
  expect((await get(media, stranger)).status).toBe(404);
  expect((await get(`/shared/${next.id}`, stranger)).status).toBe(200);
  await api.request(`/cases/${id}/share`, { method: "DELETE", headers: browser(1) });
  expect((await get(`/shared/${next.id}`, stranger)).status).toBe(404);
  expect((await get(`/shared/${next.id}/media/${picture.id}`, stranger)).status).toBe(404);
});
