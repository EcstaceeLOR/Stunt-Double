import { RANGE_SITES, type RangeSite } from "@stunt-double/range";
import { beforeEach, expect, test } from "vitest";
import { createLog } from "../log.ts";
import { record } from "../signals/practice-visit.ts";
import type { VisitRecord } from "../signals/visit-record.ts";
import { CaseStore } from "../store/case-store.ts";
import { openDatabase } from "../store/database.ts";
import { plainVerdict, withinFacts } from "../verdict/rules.ts";
import { newSignalId } from "../store/ids.ts";
import { fingerprint } from "./fingerprint.ts";
import { Fingerprints } from "./fingerprints.ts";
import { openPinecone, type ScamIndex } from "./pinecone.ts";

const log = createLog("error", () => undefined);
let store: CaseStore;
let prints: Fingerprints;
const startAgain = (findIndex?: () => Promise<ScamIndex | null>): void => {
  const db = openDatabase(":memory:");
  store = new CaseStore(db);
  prints = new Fingerprints({ db, log, ...(findIndex ? { findIndex } : {}) });
};
beforeEach(() => startAgain());
const sighting = (visit: VisitRecord, host: string) => ({
  caseId: store.createCase({ url: `https://${host}/` }).id,
  ...{ host, practice: false, print: fingerprint(visit) },
});

/** The same kit dressed up as another company, with other prices. */
const renamed = (visit: VisitRecord): VisitRecord =>
  JSON.parse(
    JSON.stringify(visit)
      .replaceAll("parcel", "package")
      .replaceAll("SW-4471-0923", "BF 20 118")
      .replaceAll("1.99", "2.45"),
  ) as VisitRecord;

test("a renamed copy of a trap is matched to the original", async () => {
  const original = await record("parcel-fee");
  const copy = sighting(renamed(original), "falcon.top");
  expect(copy.print).not.toEqual(fingerprint(original));
  expect(await prints.recognise(copy)).toBeNull();

  prints.keep(sighting(original, "swiftwing.top"));
  const seen = await prints.recognise(copy);
  expect(seen?.summary).toMatch(/^We’ve seen this trick before, at another address\. It used the/);
  expect(seen?.summary).toContain("asked for the same things in the same order");
  // Our own traps don't count for real sites.
  expect(await prints.recognise({ ...copy, practice: true })).toBeNull();
});

/** Some of our traps are the parcel one again, hidden in a different way. */
const sameKit = (one: RangeSite, other: RangeSite): boolean =>
  Object.values(one.pages).some((page) => Object.values(other.pages).includes(page));

test("different traps are not taken for each other", async () => {
  const visits = await Promise.all(
    RANGE_SITES.map(async (site) => ({ site, visit: await record(site.id) })),
  );
  for (const { site, visit } of visits) {
    startAgain();
    for (const other of visits)
      if (!sameKit(site, other.site)) prints.keep(sighting(other.visit, `${other.site.id}.top`));
    expect(await prints.recognise(sighting(visit, "new.top")), site.id).toBeNull();
  }
});

test("a likeness never decides anything alone", async () => {
  const shop = await record("small-shop");
  prints.keep(sighting(shop, "old.top"));
  const seen = sighting(shop, "new.top");
  const signal = (await prints.recognise(seen))!;
  const facts = {
    visit: { ...shop, steps: shop.steps.map((s) => ({ ...s, requested: ["password" as const] })) },
    signals: [{ ...signal, id: newSignalId(), caseId: seen.caseId }],
    official: null,
  };
  expect(withinFacts("scam", facts)).not.toBe("scam");
  expect(plainVerdict(facts).outcome).toBe("could_not_tell");
});

test("only numbers are kept, and they go when the case does", async () => {
  const visit = await record("parcel-fee");
  const first = sighting(visit, "swiftwing.top");
  prints.keep(first);
  expect(JSON.stringify(first.print)).not.toMatch(/swiftwing|parcel|£|falcon/i);
  const again = sighting(visit, "swiftwing.top");
  expect((await prints.recognise(again))?.summary).toContain("on this very site");
  store.deleteCase(first.caseId);
  expect(await prints.recognise(again)).toBeNull();
});

/** Pinecone, as far as we use it. */
function standIn() {
  const spaces = new Map<string, Map<string, number[]>>();
  const said: string[] = [];
  let made: { ready: boolean } | null = null;
  let broken = false;
  const send: typeof fetch = (input, init) => {
    const path = new URL(input as string).pathname.replace("/gateway/pinecone/", "");
    const text = typeof init?.body === "string" ? init.body : "{}";
    said.push(`${path} ${text}`);
    const answer = (status: number, json: object) =>
      Promise.resolve(Response.json(json, { status }));
    if (broken) return answer(503, {});
    if (path === "indexes") {
      made = { ready: false };
      return answer(201, {});
    }
    if (path === "indexes/stunt-double-scams") {
      if (!made) return answer(404, {});
      const status = { ...made };
      made.ready = true;
      return answer(200, { dimension: 512, status });
    }
    const body = JSON.parse(text) as {
      namespace: string;
      vectors?: { id: string; values: number[] }[];
      vector?: number[];
      topK?: number;
      ids?: string[];
    };
    const space = spaces.get(body.namespace) ?? new Map<string, number[]>();
    spaces.set(body.namespace, space);
    for (const { id, values } of body.vectors ?? []) space.set(id, values);
    for (const id of body.ids ?? []) space.delete(id);
    const { vector } = body;
    if (!vector) return answer(200, {});
    const dot = (one: number[], other: number[]) =>
      one.reduce((sum, value, n) => sum + value * (other[n] ?? 0), 0);
    const closeness = (values: number[]) =>
      dot(vector, values) / Math.sqrt(dot(vector, vector) * dot(values, values));
    const matches = [...space]
      .map(([id, values]) => ({ id, score: closeness(values) }))
      .sort((one, other) => other.score - one.score)
      .slice(0, body.topK);
    return answer(200, { matches });
  };
  return {
    open: () => openPinecone("https://api.sprites.dev/gateway/pinecone/", send),
    said,
    count: () => spaces.get("real")?.size ?? 0,
    breakIt: () => (broken = true),
  };
}

test("Pinecone finds the same scam, and forgets it when the case goes", async () => {
  const pinecone = standIn();
  startAgain(pinecone.open);
  const original = await record("parcel-fee");
  const first = sighting(original, "swiftwing.top");
  prints.keep(first);
  prints.keep(sighting(await record("bank-login"), "bank.top"));
  const copy = sighting(renamed(original), "falcon.top");
  // The index takes a moment to be made. Until then, everything is compared here.
  await prints.sync();
  expect(pinecone.count()).toBe(0);
  expect(await prints.recognise(copy)).not.toBeNull();
  await prints.sync();
  await prints.sync();
  expect(pinecone.count()).toBe(2);
  expect((await prints.recognise(copy))?.summary).toContain("at another address");
  expect(pinecone.said.at(-1)).toContain("/query");

  expect(pinecone.said.join()).not.toMatch(/case_|\.top|parcel-fee|swiftwing/i);
  store.deleteCase(first.caseId);
  await prints.sync();
  expect(pinecone.count()).toBe(1);
  expect(await prints.recognise(copy)).toBeNull();
});

test("nothing depends on Pinecone being there", async () => {
  const pinecone = standIn();
  startAgain(pinecone.open);
  const original = await record("parcel-fee");
  prints.keep(sighting(original, "swiftwing.top"));
  for (let n = 0; n < 3; n++) await prints.sync();
  expect(pinecone.count()).toBe(1);
  pinecone.breakIt();
  expect(await prints.recognise(sighting(renamed(original), "falcon.top"))).not.toBeNull();
  await prints.sync();
});
