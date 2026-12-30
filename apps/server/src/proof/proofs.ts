import { randomBytes } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { CaseId, CaseView } from "@stunt-double/shared";
import type { Log } from "../log.ts";
import type { CaseStore } from "../store/case-store.ts";
import type { EvidenceFiles } from "../store/evidence-files.ts";
import type { Box } from "./box.ts";
import { evidencePdf } from "./evidence-pdf.ts";

export interface ProofsOptions {
  db: DatabaseSync;
  store: CaseStore;
  files: EvidenceFiles;
  log: Log;
  /** Null while Box is not connected. */
  findBox: () => Promise<Box | null>;
}

/** Longer than any upload takes, so what is still without a link by then was broken off. */
const BROKEN_OFF_MS = 10 * 60_000;
const HOUR_MS = 60 * 60_000;
/** Box gives us 10 GB, and nobody should be able to fill it for everyone else. */
export const MOST = { atOnce: 1000, perHour: 60 };

/** Evidence files that people asked for. Each visit has one folder at Box at most. */
export class Proofs {
  readonly #options: ProofsOptions;
  readonly #making = new Map<CaseId, Promise<string | null>>();
  #made: number[] = [];
  #box: Box | null = null;
  #tidying: Promise<void> | undefined;

  constructor(options: ProofsOptions) {
    this.#options = options;
  }

  get ready(): boolean {
    return this.#box !== null;
  }

  linkOf(id: CaseId): string | null {
    const row = this.#options.db
      .prepare("SELECT url FROM proof_folders WHERE case_id = ? AND url IS NOT NULL")
      .get(id);
    return typeof row?.["url"] === "string" ? row["url"] : null;
  }

  /** Null when it can’t be done right now. Asking twice gives the same link. */
  async make(view: CaseView): Promise<string | null> {
    const there = this.linkOf(view.id);
    if (there) return there;
    const making = this.#making.get(view.id) ?? this.#make(view);
    this.#making.set(view.id, making);
    return making.finally(() => this.#making.delete(view.id));
  }

  /** The link stops working at once, or within ten minutes if Box is away. */
  async takeBack(id: CaseId): Promise<void> {
    this.#options.db
      .prepare("UPDATE proof_folders SET url = NULL, created_at = 0 WHERE case_id = ?")
      .run(id);
    // One that is going on may have looked already.
    await this.#tidying;
    await this.tidy();
  }

  /** Looks for Box, and deletes there what has no visit any more. What fails is tried again. */
  tidy(): Promise<void> {
    this.#tidying ??= this.#tidy().finally(() => (this.#tidying = undefined));
    return this.#tidying;
  }

  async #tidy(): Promise<void> {
    const { db, log, findBox } = this.#options;
    try {
      this.#box = await findBox();
      if (!this.#box) return;
      const left = db
        .prepare(
          `SELECT folder FROM proof_folders WHERE (url IS NULL AND created_at < ?)
           OR case_id NOT IN (SELECT id FROM cases)`,
        )
        .all(Date.now() - BROKEN_OFF_MS);
      for (const { folder } of left) {
        await this.#box.remove(String(folder));
        db.prepare("DELETE FROM proof_folders WHERE folder = ?").run(String(folder));
      }
    } catch (error) {
      log.warn(`Not everything at Box is up to date: ${String(error)}`);
    }
  }

  async #make(view: CaseView): Promise<string | null> {
    const { db, store, files, log } = this.#options;
    const box = this.#box;
    this.#made = this.#made.filter((at) => at > Date.now() - HOUR_MS);
    const { folders } = db.prepare("SELECT count(*) AS folders FROM proof_folders").get() ?? {};
    if (!box || this.#made.length >= MOST.perHour || Number(folders) >= MOST.atOnce) return null;
    this.#made.push(Date.now());
    try {
      const evidence = view.runs.flatMap((run) => store.evidence(run.id));
      const read = async (id: string) => {
        const item = evidence.find((one) => one.id === id);
        return item ? files.get(item.sha256).catch(() => null) : null;
      };
      const pdf = await evidencePdf(view, read);
      if (!pdf) return null;
      const day = new Date(view.createdAt).toISOString().slice(0, 10);
      // Whoever has the link sees this name, so it says nothing about the visit.
      const folder = await box.makeFolder(`${day} ${randomBytes(4).toString("hex")}`);
      // Written down first, so that a folder is never forgotten there.
      db.prepare("INSERT INTO proof_folders (folder, case_id, created_at) VALUES (?, ?, ?)").run(
        ...[folder, view.id, Date.now()],
      );
      const film = view.runs.at(-1)?.media.find(({ kind }) => kind === "video");
      const video = film && (await read(film.id));
      await Promise.all([
        box.put(folder, "evidence.pdf", "application/pdf", pdf),
        video && box.put(folder, "film.webm", "video/webm", video),
      ]);
      const url = await box.share(folder);
      db.prepare("UPDATE proof_folders SET url = ? WHERE folder = ? AND created_at > 0").run(
        ...[url, folder],
      );
      return this.linkOf(view.id);
    } catch (error) {
      log.warn(`No evidence file was made: ${String(error)}`);
      return null;
    }
  }
}
