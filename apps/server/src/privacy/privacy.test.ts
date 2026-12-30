import { execFileSync } from "node:child_process";
import { globSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { OUTSIDE_SERVICES } from "@stunt-double/shared/outside";
import { afterAll, expect, test } from "vitest";
import { createLog } from "../log.ts";
import { CaseStore } from "../store/case-store.ts";
import { openDatabase } from "../store/database.ts";
import { EvidenceFiles } from "../store/evidence-files.ts";
import { forgetOld } from "./forget.ts";
import { hidePersonal } from "./hide-personal.ts";
import { zip, type ZipEntry } from "./zip.ts";

const dir = mkdtempSync(join(tmpdir(), "stunt-double-privacy-"));
afterAll(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});

test.each([
  ["Dear Ada Obi, pay £2.99 today", "Dear [name], pay £2.99 today"],
  ["Hi José, ada.obi+post@mail.example is locked", "Hi [name], [email address] is locked"],
  ["Hello Mr. O’Brien. Call +234 803 555 0199", "Hello Mr. [name]. Call [number]"],
  ["Card 4111 1111 1111 1111 was used on 12/01/2027", "Card [number] was used on 12/01/2027"],
  // What says something about the sender, or about where a link goes, has to stay.
  ["Dear Customer, your parcel is held", "Dear Customer, your parcel is held"],
  ["Pay at https://royal-mail.top/t/123456789", "Pay at https://royal-mail.top/t/123456789"],
  ["https://pay.top/?to=ada%40mail.example", "https://pay.top/?to=[email address]"],
])("what goes to others says nothing about the person: %s", (said, sent) => {
  expect(hidePersonal(said)).toBe(sent);
});

test("a deleted visit leaves nothing behind, on disk or in the database", async () => {
  let now = Date.UTC(2027, 0, 1);
  const path = join(dir, "forget.db");
  const db = openDatabase(path);
  const store = new CaseStore(db, () => now);
  const files = new EvidenceFiles(join(dir, "evidence"));
  const visit = async (message: string, pictures: string[]) => {
    const { id } = store.createCase({ url: "https://parcel.top/", message });
    const run = store.startRun(id, { name: `d-${message}`, templateVersion: "v", persona: null });
    for (const picture of pictures)
      store.addEvidence({
        runId: run.id,
        stepId: null,
        kind: "screenshot",
        at: 0,
        mediaType: "image/jpeg",
        ...(await files.put(Buffer.from(picture))),
      });
    store.finishRun(run.id, "goal_reached");
    store.moveCase(id, "cancelled");
    return id;
  };
  const old = await visit("zebra-crossing-secret", ["only the old one", "both of them"]);
  now += 20 * 86_400_000;
  const recent = await visit("still wanted", ["both of them"]);
  const lost = await files.put(Buffer.from("no visit has this any more"));

  const log = createLog("error", () => undefined);
  now += 11 * 86_400_000;
  // The files themselves were written just now, by the clock of this computer.
  await forgetOld({ store, files, keepDays: 30, log }, Math.max(now, Date.now() + 2 * 86_400_000));

  expect(() => store.getCase(old)).toThrow();
  expect(store.getCase(recent).message).toBe("still wanted");
  const left = (await files.all()).map(({ sha256 }) => sha256);
  expect(left).toEqual([store.evidence(store.runs(recent)[0]!.id)[0]!.sha256]);
  expect(left).not.toContain(lost.sha256);
  db.close();
  for (const file of globSync(`${path.replaceAll("\\", "/")}*`))
    expect(readFileSync(file).includes("zebra-crossing-secret")).toBe(false);
});

test("the privacy page names everyone the code talks to", () => {
  const sources = globSync("**/*.ts", {
    cwd: join(import.meta.dirname, ".."),
    exclude: (name) => /test(ing)?\.ts$|pretend-|official-sites|practice-visit/.test(name),
  }).map((file) => readFileSync(join(import.meta.dirname, "..", file), "utf8"));
  expect(sources.length).toBeGreaterThan(30);
  const found = sources.flatMap((source) => [
    ...[...source.matchAll(/https?:\/\/(?:\$\{[^}]*\}|[\w.-])*?([\w-]+\.[a-z]+)(?=[/`"'])/g)].map(
      ([, host]) => host,
    ),
    ...[...source.matchAll(/findConnection\("(\w+)"\)/g)].map(([, name]) => name),
  ]);
  const listed = OUTSIDE_SERVICES.flatMap(({ reachedAt }) => reachedAt);
  const known = (name: string | undefined) =>
    // Only used to show how an address is read.
    name === "paypal.com" || listed.some((one) => name !== undefined && one.endsWith(name));
  expect(found).toContain("rdap.org");
  expect(found).toContain("Claude");
  expect(found.filter((name) => !known(name))).toEqual([]);
});

test.skipIf(process.platform === "win32")("other programs can open the zip file", async () => {
  // eslint-disable-next-line @typescript-eslint/require-await
  async function* entries(): AsyncGenerator<ZipEntry> {
    yield { name: "one/visit.json", content: Buffer.from("{}") };
    yield { name: "one/001-screenshot.jpg", content: Buffer.alloc(70_000, 7) };
  }
  const file = join(dir, "visits.zip");
  await writeFile(file, zip(entries()));
  expect(execFileSync("unzip", ["-t", file], { encoding: "utf8" })).toContain("No errors");
  expect(execFileSync("unzip", ["-p", file, "one/visit.json"], { encoding: "utf8" })).toBe("{}");
});
