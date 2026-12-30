import { createPublicKey, verify } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createLog } from "../log.ts";
import { CaseStore } from "../store/case-store.ts";
import { openDatabase } from "../store/database.ts";
import { Notices } from "./notices.ts";
import { introduce, isPushService, publicPushKey, pushKey, pushWith } from "./push.ts";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "stunt-double-notices-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const PHONE = "https://fcm.googleapis.com/fcm/send/abc";

test("we only ever call the makers of browsers", () => {
  expect(isPushService(PHONE)).toBe(true);
  expect(isPushService("https://updates.push.services.mozilla.com/wpush/v2/x")).toBe(true);
  expect(isPushService("https://web.push.apple.com/x")).toBe(true);
  for (const other of [
    "http://fcm.googleapis.com/x",
    "https://fcm.googleapis.com:8443/x",
    "https://fcm.googleapis.com.evil.example/x",
    "https://evilfcm.googleapis.com.example/x",
    "https://notpush.apple.com/x",
    "https://127.0.0.1/x",
    "not an address",
  ])
    expect(isPushService(other), other).toBe(false);
});

test("the key stays the same, and what it signs can be checked", () => {
  const file = join(dir, "push-key.pem");
  const key = pushKey(file);
  expect(publicPushKey(pushKey(file))).toBe(publicPushKey(key));
  expect(Buffer.from(publicPushKey(key), "base64url")).toHaveLength(65);
  const header = introduce(PHONE, key, "https://site.example", 1000);
  const [, token = ""] = /^vapid t=([^,]+), k=/.exec(header) ?? [];
  const [head, body = "", signature = ""] = token.split(".");
  expect(JSON.parse(Buffer.from(body, "base64url").toString())).toEqual({
    aud: "https://fcm.googleapis.com",
    exp: 43_201,
    sub: "https://site.example",
  });
  const by = { key: createPublicKey(key), dsaEncoding: "ieee-p1363" } as const;
  const signed = Buffer.from(`${head}.${body}`);
  expect(verify("sha256", signed, by, Buffer.from(signature, "base64url"))).toBe(true);
});

test("whoever asked is told once, and the push service learns nothing", async () => {
  const db = openDatabase(join(dir, "test.db"));
  const cases = new CaseStore(db);
  const sent: RequestInit[] = [];
  const notices = new Notices({
    db,
    store: cases,
    push: pushWith(pushKey(join(dir, "key.pem")), "https://site.example", (_, init) => {
      sent.push(init ?? {});
      return Promise.resolve(new Response(null, { status: 201 }));
    }),
    publicKey: "",
    log: createLog("error", () => undefined),
  });
  const { id } = cases.createCase({ url: "https://zebra-crossing.example/" });
  notices.ask(id, PHONE);
  notices.ask(id, PHONE);
  expect(notices.newest([id])).toBeNull();

  cases.moveCase(id, "checking");
  cases.moveCase(id, "failed", "No Double could be made.");
  await notices.tell(id);
  await notices.tell(id);
  expect(sent).toHaveLength(1);
  expect(sent[0]?.body).toBeUndefined();
  expect(JSON.stringify(sent)).not.toContain("zebra-crossing");

  // Another browser hears nothing, and this one hears it once.
  expect(notices.newest([])).toBeNull();
  expect(notices.newest([id])).toMatchObject({
    title: "The visit didn’t work.",
    url: `/case/${id}`,
  });
  expect(notices.newest([id])).toBeNull();
  db.close();
});
