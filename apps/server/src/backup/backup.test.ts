import { createHash, createPublicKey, generateKeyPairSync } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { makePersona } from "../personas/persona.ts";
import { CaseStore } from "../store/case-store.ts";
import { DATABASE, openDatabase } from "../store/database.ts";
import { EvidenceFiles } from "../store/evidence-files.ts";
import { dropReplaced, makeBackup, REPLACED, RESTORE_FILE, restoreIfAsked } from "./archive.ts";
import { publicHalf, unseal } from "./seal.ts";
import { keepInTigris } from "./tigris.ts";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "stunt-double-backup-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));

const { privateKey } = generateKeyPairSync("x25519");
const owner = publicHalf(createPublicKey(privateKey));

/** A place with one visit, which had one picture. The database stays open, as on Home. */
async function home(name: string, url: string) {
  const data = join(dir, name);
  const db = openDatabase(join(data, DATABASE));
  const store = new CaseStore(db);
  const files = new EvidenceFiles(join(data, "evidence"));
  const { id } = store.createCase({ url });
  store.moveCase(id, "checking");
  store.moveCase(id, "queued");
  store.moveCase(id, "running");
  const persona = makePersona({ country: "GB", emailDomain: "example.com" });
  const run = store.startRun(id, { name: "double-1", templateVersion: "v1", persona });
  const { sha256, bytes } = await files.put(Buffer.from(`a picture of ${url}`));
  store.addEvidence({
    ...{ runId: run.id, stepId: null, kind: "screenshot", at: 0 },
    ...{ mediaType: "image/jpeg", sha256, bytes },
  });
  return { data, db, store, files, id, sha256 };
}

test("a backup brings every visit and picture back, and what it replaced goes after a day", async () => {
  const before = await home("before", "https://first.example/");
  const sealed = join(dir, "one.sealed");
  await makeBackup(before.data, sealed, owner);
  before.db.close();
  expect(readdirSync(before.data).filter((name) => name.startsWith("backup-"))).toEqual([]);

  const after = await home("after", "https://second.example/");
  after.db.close();
  const archive = join(after.data, RESTORE_FILE);
  await unseal(sealed, archive, privateKey);
  expect(await restoreIfAsked(after.data)).toEqual({ visits: 1, films: 1 });

  const db = openDatabase(join(after.data, DATABASE));
  expect(new CaseStore(db).getCase(before.id).url).toBe("https://first.example/");
  expect(() => new CaseStore(db).getCase(after.id)).toThrow();
  db.close();
  const files = new EvidenceFiles(join(after.data, "evidence"));
  expect((await files.get(before.sha256)).toString()).toBe("a picture of https://first.example/");
  // It happens once, and not again at the next start.
  expect(await restoreIfAsked(after.data)).toBeNull();

  const hour = 60 * 60_000;
  await dropReplaced(after.data, Date.now() + hour);
  expect(existsSync(join(after.data, REPLACED, DATABASE))).toBe(true);
  await dropReplaced(after.data, Date.now() + 25 * hour);
  expect(existsSync(join(after.data, REPLACED))).toBe(false);
}, 30_000);

test("only the owner’s key opens it, and a change of one bit is noticed", async () => {
  const { data, db } = await home("one", "https://zebra-crossing.example/");
  const sealed = join(dir, "one.sealed");
  await makeBackup(data, sealed, owner);
  db.close();
  const contents = readFileSync(sealed);
  expect(contents.includes("zebra-crossing")).toBe(false);

  const opened = join(dir, "opened");
  const stranger = generateKeyPairSync("x25519").privateKey;
  await expect(unseal(sealed, opened, stranger)).rejects.toThrow("doesn’t open");
  contents[Math.floor(contents.length / 2)]! ^= 1;
  writeFileSync(sealed, contents);
  await expect(unseal(sealed, opened, privateKey)).rejects.toThrow("doesn’t open");
  writeFileSync(sealed, "something else entirely");
  await expect(unseal(sealed, opened, privateKey)).rejects.toThrow("not a backup");
  expect(existsSync(opened)).toBe(false);
}, 30_000);

test("a damaged backup is refused and nothing changes", async () => {
  const { data, db, id } = await home("one", "https://first.example/");
  db.close();
  writeFileSync(join(data, RESTORE_FILE), "not an archive");
  await expect(restoreIfAsked(data)).rejects.toThrow();
  const again = openDatabase(join(data, DATABASE));
  expect(new CaseStore(again).getCase(id).url).toBe("https://first.example/");
  again.close();
  expect(existsSync(join(data, RESTORE_FILE))).toBe(false);
}, 30_000);

test("a nightly copy is read back, and has one place for each day of the week", async () => {
  const kept = new Map<string, Buffer>();
  let spoil = false;
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      if (request.method === "PUT") kept.set(request.url ?? "", Buffer.concat(chunks));
      const back = request.method === "GET" ? kept.get(request.url ?? "") : undefined;
      response.end(back && spoil ? back.subarray(1) : back);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/gateway/`;
  const file = join(dir, "tonight.sealed");
  writeFileSync(file, Buffer.alloc(100_000, 7));
  const wednesday = new Date("2026-12-30T02:30:00Z");
  try {
    await keepInTigris(address, "backups", file, wednesday);
    const [[path, there] = []] = kept;
    expect(path).toBe("/gateway/backups/stunt-double-wednesday.sealed");
    const hash = (content: Buffer) => createHash("sha256").update(content).digest("hex");
    expect(hash(there!)).toBe(hash(await readFile(file)));
    spoil = true;
    await expect(keepInTigris(address, "backups", file, wednesday)).rejects.toThrow("not the one");
  } finally {
    server.close();
  }
});
