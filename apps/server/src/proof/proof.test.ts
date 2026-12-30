import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CaseView } from "@stunt-double/shared";
import { afterEach, beforeEach, expect, test } from "vitest";
import { checkLink } from "../links/check-link.ts";
import { createLog } from "../log.ts";
import { CaseStore } from "../store/case-store.ts";
import { openDatabase } from "../store/database.ts";
import { EvidenceFiles } from "../store/evidence-files.ts";
import { newSignalId } from "../store/ids.ts";
import { openBox } from "./box.ts";
import { evidencePdf } from "./evidence-pdf.ts";
import { jpegSize, linesOf, widthOf } from "./pdf.ts";
import { PretendBox } from "./pretend-box.ts";
import { MOST_PER_HOUR, Proofs } from "./proofs.ts";

/** The smallest start of a JPEG that says how large it is: 412 by 915, in colour. */
const JPEG = Buffer.from("ffd8ffe000040000ffc0000b080393019c03010000ffd9", "hex");
const START = Date.UTC(2026, 11, 30, 14, 3, 0);

let dir: string;
let db: ReturnType<typeof openDatabase>;
let store: CaseStore;
let files: EvidenceFiles;
let box: PretendBox;
let proofs: Proofs;
let warned: string[];
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "stunt-double-proof-"));
  db = openDatabase(":memory:");
  store = new CaseStore(db);
  files = new EvidenceFiles(dir);
  box = new PretendBox();
  warned = [];
  proofs = new Proofs({
    ...{ db, store, files, site: "https://site.example" },
    log: createLog("warn", (line) => warned.push(line)),
    findBox: () => Promise.resolve(openBox("https://gateway.example/box/1/", box.send)),
  });
});
afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

/** A visit that is over, with one picture and a film. */
async function visit(url = "https://parcel-1.top/pay?user=ada", outcome = "scam") {
  const { id } = store.createCase({
    ...{ url, message: "Ada, your parcel is waiting", target: "site", language: "en" },
    visitor: { id: "ada", network: "1" },
  });
  store.moveCase(id, "checking");
  store.moveCase(id, "queued");
  store.moveCase(id, "running");
  const run = store.startRun(id, { name: "d", templateVersion: "v", persona: null });
  const keep = async (kind: "screenshot" | "video", mediaType: string, content: Uint8Array) =>
    store.addEvidence({
      ...{ runId: run.id, stepId: null, kind, mediaType, at: 9000 },
      ...(await files.put(content)),
    });
  const shot = await keep("screenshot", "image/jpeg", JPEG);
  const film = await keep("video", "video/webm", Buffer.from("film"));
  const step = "step_aaaaaaaaaaaaaaaaaaaaaa";
  return CaseView.parse({
    ...{ id, status: "ready", url, failureReason: null, ahead: null, share: null, watching: null },
    ...{ createdAt: START, updatedAt: START, link: checkLink(url) },
    runs: [
      {
        ...{ id: run.id, attempt: 1, templateVersion: null, persona: null, stages: [] },
        ...{ stopReason: "goal_reached", startedAt: START, finishedAt: START + 60_000 },
        media: [film, shot].map(({ id, kind, at }) => ({ id, kind, at })),
        steps: [
          {
            ...{ id: step, index: 0, at: 9000, note: "Went on", action: "fill", pageUrl: url },
            ...{ pageTitle: "Pay", requested: ["card_number"], handedOver: ["card_number"] },
            target: { label: "Card", box: null, typed: "5555555555554444" },
            ...{ speaksToAi: false, blockedBy: null },
          },
        ],
      },
    ],
    signals: [
      {
        ...{ id: newSignalId(), stepId: step, kind: "made_up_card", state: "warning" },
        ...{ summary: "It accepted a card that doesn’t exist.", source: "What it did next" },
      },
    ],
    verdict: {
      ...{ outcome, headline: "كان يريد بطاقتك", turningPoint: step, createdAt: START, claims: [] },
    },
  });
}

/** Everything a PDF of ours says. Its text is in it letter by letter, as hex. */
const said = (pdf: Uint8Array): string =>
  [
    ...Buffer.from(pdf)
      .toString("latin1")
      .matchAll(/<([0-9a-f]+)> Tj/g),
  ]
    .map(([, hex = ""]) => Buffer.from(hex, "hex").toString("latin1"))
    .join(" ");

test("the evidence says what happened and when, and nothing about the person", async () => {
  const pdf = await evidencePdf(await visit(), () => Promise.resolve(JPEG), null);
  const text = said(pdf ?? Buffer.alloc(0));
  expect(text).toContain("hxxps://parcel-1[.]top/pay");
  expect(text).toContain("30 December 2026 at 14:03:00");
  expect(text).toContain("It accepted a card that doesn\u0092t exist.");
  expect(text).toContain("Step 1, at 14:03:09");
  expect(text).toContain("5555555555554444");
  expect(text).not.toMatch(/ada|waiting|PRACTICE|\?\?/i);
});

test("every page about one of our own traps says so", async () => {
  const practice = await visit("https://parcel-fee.example.com/");
  const pdf = await evidencePdf(practice, () => Promise.resolve(JPEG), null);
  const pages = String(pdf?.toString("latin1").match(/\/Type \/Page /g)?.length);
  expect(said(pdf ?? Buffer.alloc(0)).match(/PRACTICE ONLY/g)).toHaveLength(Number(pages));
});

test("a PDF points at each of its parts, so that every reader can open it", async () => {
  const file = (await evidencePdf(await visit(), () => Promise.resolve(JPEG), null))?.toString(
    "latin1",
  );
  const table = Number(/startxref\n(\d+)/.exec(file ?? "")?.[1]);
  const places = [...(file ?? "").slice(table).matchAll(/^(\d{10}) 00000 n /gm)].map(([, at]) =>
    Number(at),
  );
  expect(places.length).toBeGreaterThan(8);
  for (const [n, at] of places.entries())
    expect(file?.slice(at, at + 12)).toMatch(new RegExp(`^${n + 1} 0 obj`));
  expect(jpegSize(JPEG)).toEqual({ width: 412, height: 915, colours: 3 });
  expect(jpegSize(Buffer.from("not a picture"))).toBeNull();
});

test("lines fit, even with an address that has no spaces", () => {
  const style = { size: 10 };
  const lines = linesOf(`Look at ${"parcel".repeat(30)} now`, 200, style);
  expect(Math.max(...lines.map((line) => widthOf(line, style)))).toBeLessThanOrEqual(200);
  expect(lines.join("").replaceAll(" ", "")).toBe(`Lookat${"parcel".repeat(30)}now`);
});

test("Box gets both files locked, and they come back exactly as they were", async () => {
  const view = await visit();
  expect(await proofs.make(view)).toBeNull();
  await proofs.look();
  expect(proofs.ready).toBe(true);
  const [one, two] = await Promise.all([proofs.make(view), proofs.make(view)]);
  expect(one).toMatch(/^[\w-]{22}$/);
  expect([two, await proofs.make(view), proofs.of(view.id)]).toEqual([one, one, one]);
  const kept = [...box.files.values()];
  expect(box.folders).toEqual(["Stunt Double evidence"]);
  expect(kept).toHaveLength(2);
  for (const { name, content } of kept) {
    expect(name).toMatch(/^\d{4}-\d\d-\d\d [0-9a-f]{12}( film)?\.locked$/);
    expect(Buffer.from(content).toString("latin1")).not.toMatch(/%PDF|film|parcel/);
  }
  const pdf = await proofs.open(one ?? "", "pdf");
  expect(pdf?.toString("latin1")).toMatch(/^%PDF/);
  expect(said(pdf ?? Buffer.alloc(0)).replaceAll(" ", "")).toContain(`/proof/${one}/film`);
  expect(String(await proofs.open(one ?? "", "film"))).toBe("film");
  expect(await proofs.open("somebody-guessing-here", "pdf")).toBeNull();
});

test("nobody can open the file once its person took it back or deleted the visit", async () => {
  await proofs.look();
  const [one, two] = [await visit(), await visit("https://parcel-2.top/pay")];
  const links = [await proofs.make(one), await proofs.make(two)].map(String);
  proofs.takeBack(one.id);
  store.deleteCase(two.id);
  expect(proofs.of(one.id)).toBeNull();
  for (const link of links) expect(await proofs.open(link, "pdf")).toBeNull();
  expect(db.prepare("SELECT count(*) AS n FROM proofs").get()).toEqual({ n: 0 });
  // Asked for again, it is a new one with a new key and a new link.
  expect(links).not.toContain(await proofs.make(one));
});

test("a file that was changed or swapped at Box is not given to anyone", async () => {
  await proofs.look();
  const link = String(await proofs.make(await visit()));
  const [pdf, film] = [...box.files.values()];
  if (!pdf || !film) throw new Error("Both should be there");
  const { content } = pdf;
  pdf.content = film.content;
  await expect(proofs.open(link, "pdf")).rejects.toThrow();
  pdf.content = content.map((byte, n) => (n === 40 ? byte ^ 1 : byte));
  await expect(proofs.open(link, "pdf")).rejects.toThrow();
  pdf.content = content.slice(0, 20);
  await expect(proofs.open(link, "pdf")).rejects.toThrow();
});

test("nobody gets a link while Box is having a bad day", async () => {
  await proofs.look();
  const view = await visit();
  box.broken = 503;
  expect(await proofs.make(view)).toBeNull();
  expect(proofs.of(view.id)).toBeNull();
  expect(warned.join()).toContain("503");
  box.broken = null;
  expect(await proofs.make(view)).not.toBeNull();
});

test("nobody can fill Box for everyone else", async () => {
  await proofs.look();
  const view = await visit();
  for (let n = 0; n < MOST_PER_HOUR; n++) {
    expect(await proofs.make(view)).not.toBeNull();
    proofs.takeBack(view.id);
  }
  expect(await proofs.make(view)).toBeNull();
});

test("there is no evidence file unless it was a scam for certain", async () => {
  await proofs.look();
  expect(await proofs.make(await visit(undefined, "very_suspicious"))).toBeNull();
  expect(box.files.size).toBe(0);
});
