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
import { Proofs } from "./proofs.ts";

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
    ...{ db, store, files },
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
  const pdf = await evidencePdf(await visit(), () => Promise.resolve(JPEG));
  const text = said(pdf ?? Buffer.alloc(0));
  expect(text).toContain("hxxps://parcel-1[.]top/pay");
  expect(text).toContain("30 December 2026 at 14:03:00");
  expect(text).toContain("It accepted a card that doesn\u0092t exist.");
  expect(text).toContain("Step 1, at 14:03:09");
  expect(text).toContain("5555555555554444");
  expect(text).not.toMatch(/ada|waiting|PRACTICE|\?\?/i);
});

test("every page about one of our own traps says so", async () => {
  const pdf = await evidencePdf(await visit("https://parcel-fee.example.com/"), () =>
    Promise.resolve(JPEG),
  );
  const pages = String(pdf?.toString("latin1").match(/\/Type \/Page /g)?.length);
  expect(said(pdf ?? Buffer.alloc(0)).match(/PRACTICE ONLY/g)).toHaveLength(Number(pages));
});

test("a PDF points at each of its parts, so that every reader can open it", async () => {
  const file = (await evidencePdf(await visit(), () => Promise.resolve(JPEG)))?.toString("latin1");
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

test("the file and the film go into one folder, and its link is the same every time", async () => {
  const view = await visit();
  expect(await proofs.make(view)).toBeNull();
  await proofs.tidy();
  expect(proofs.ready).toBe(true);
  const [one, two] = await Promise.all([proofs.make(view), proofs.make(view)]);
  expect(one).toMatch(/^https:\/\/app\.box\.example\/s\/\d+$/);
  expect([two, await proofs.make(view), proofs.linkOf(view.id)]).toEqual([one, one, one]);
  const [ours, folder, ...more] = [...box.folders.values()];
  expect(ours?.name).toBe("Stunt Double evidence");
  expect(folder?.name).toMatch(/^2026-12-30 [0-9a-f]{8}$/);
  expect(more).toEqual([]);
  expect([...(folder?.files ?? [])].map(([name, { type }]) => [name, type]).sort()).toEqual([
    ["evidence.pdf", "application/pdf"],
    ["film.webm", "video/webm"],
  ]);
});

test("the folder is really deleted with the visit, or when the person takes it back", async () => {
  await proofs.tidy();
  const [one, two] = [await visit(), await visit("https://parcel-2.top/pay")];
  await proofs.make(one);
  await proofs.make(two);
  expect(box.folders.size).toBe(3);
  await proofs.takeBack(one.id);
  expect(proofs.linkOf(one.id)).toBeNull();
  expect(box.folders.size).toBe(2);
  store.deleteCase(two.id);
  box.broken = 503;
  await proofs.tidy();
  box.broken = null;
  expect(box.folders.size).toBe(2);
  await proofs.tidy();
  expect([...box.folders.values()].map(({ name }) => name)).toEqual(["Stunt Double evidence"]);
  expect(warned.join()).toContain("503");
});

test("what broke off half-way is not shown to anyone, and is cleared away later", async () => {
  await proofs.tidy();
  const view = await visit();
  const { send } = box;
  const noUploads: typeof fetch = (input, init) =>
    init?.body instanceof FormData
      ? Promise.resolve(new Response(null, { status: 500 }))
      : send(input, init);
  Object.assign(box, { send: noUploads });
  await proofs.tidy();
  expect(await proofs.make(view)).toBeNull();
  expect(proofs.linkOf(view.id)).toBeNull();
  expect(box.folders.size).toBe(2);
  db.prepare("UPDATE proof_folders SET created_at = 1").run();
  await proofs.tidy();
  expect(box.folders.size).toBe(1);
});

test("there is no evidence file unless it was a scam for certain", async () => {
  await proofs.tidy();
  expect(await proofs.make(await visit(undefined, "very_suspicious"))).toBeNull();
  expect(box.folders.size).toBe(0);
});
