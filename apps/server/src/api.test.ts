import { CaseView } from "@stunt-double/shared";
import type { Hono } from "hono";
import { beforeEach, expect, test } from "vitest";
import { createApi } from "./api.ts";
import { createLog } from "./log.ts";
import { CaseFeed } from "./runs/case-feed.ts";
import { RunQueue } from "./runs/run-queue.ts";
import { CaseStore } from "./store/case-store.ts";
import { newCaseId } from "./store/ids.ts";
import { openDatabase } from "./store/database.ts";

let api: Hono;
let store: CaseStore;
let feed: CaseFeed;
/** Ends the visit that is going on. */
let finishVisit: () => void;

beforeEach(() => {
  store = new CaseStore(openDatabase(":memory:"));
  feed = new CaseFeed();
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
  api = createApi({ store, queue, feed });
});

const post = (path: string, body?: object, headers: Record<string, string> = {}) =>
  api.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
const submit = async (url: string) =>
  CaseView.parse(await (await post("/cases", { url, message: "Pay now" })).json());

test("an ordinary link starts at once, and the next one waits its turn", async () => {
  const first = await submit("https://parcel-redelivery.top/pay");
  expect(first).toMatchObject({ status: "running", ahead: null, runs: [], verdict: null });
  const second = await submit("https://parcel-redelivery.top/pay");
  expect(second).toMatchObject({ status: "queued", ahead: 1 });
});

test("something that is not a web link is refused in plain words", async () => {
  const reply = await post("/cases", { url: "http://192.168.0.1/" });
  expect(reply.status).toBe(422);
  expect(await reply.json()).toMatchObject({ error: "private_address" });
  expect((await post("/cases", { link: "https://a.example" })).status).toBe(400);
});

test("a link that could do something by being opened waits for the person to agree", async () => {
  const asked = await submit("https://shop-login.top/reset-password?token=8f3k2j5h6g7d8s9a0");
  expect(asked.status).toBe("awaiting_confirmation");
  const agreed = CaseView.parse(await (await post(`/cases/${asked.id}/confirm`)).json());
  expect(agreed.status).toBe("running");
});

test("the message is not part of what a page can see", async () => {
  const { id } = await submit("https://parcel-redelivery.top/pay");
  expect(await (await api.request(`/cases/${id}`)).text()).not.toContain("Pay now");
});

test("other people’s cases cannot be guessed, and other websites cannot act on them", async () => {
  expect((await api.request(`/cases/${newCaseId()}`)).status).toBe(404);
  expect((await api.request("/cases/1")).status).toBe(404);
  const { id } = await submit("https://parcel-redelivery.top/pay");
  const elsewhere = { "sec-fetch-site": "cross-site" };
  expect((await post(`/cases/${id}/cancel`, undefined, elsewhere)).status).toBe(403);
});

test("the live page gets the present state first, then each change, then ends", async () => {
  const { id } = await submit("https://parcel-redelivery.top/pay");
  const live = await api.request(`/cases/${id}/live`);
  expect(live.headers.get("content-type")).toContain("text/event-stream");
  setTimeout(finishVisit, 20);
  const seen = (await live.text())
    .split("\n")
    .filter((line) => line.startsWith("data: "))
    .map((line) => CaseView.parse(JSON.parse(line.slice(6))).status);
  expect(seen).toEqual(["running", "failed"]);
});
