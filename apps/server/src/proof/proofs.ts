import { randomBytes } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { CaseId, CaseView } from "@stunt-double/shared";
import type { Log } from "../log.ts";
import type { CaseStore } from "../store/case-store.ts";
import type { EvidenceFiles } from "../store/evidence-files.ts";
import type { Box } from "./box.ts";
import { evidencePdf } from "./evidence-pdf.ts";
import { lock, newKey, unlock } from "./lock.ts";

export interface ProofsOptions {
  db: DatabaseSync;
  store: CaseStore;
  files: EvidenceFiles;
  log: Log;
  /** The address people know the site by, for the way to the film. */
  site: string;
  /** Null while Box is not connected. */
  findBox: () => Promise<Box | null>;
}

const HOUR_MS = 60 * 60_000;
/** Nobody should be able to fill Box for everyone else. */
export const MOST_PER_HOUR = 60;
/** Fly takes 50 MiB at once. A film that is longer than that is left out. */
const MOST_BYTES = 45 * 1024 * 1024;

export type ProofPart = "pdf" | "film";

/**
 * Evidence files that people asked for. Box keeps them, each locked with a key of its own, and the
 * key is only here. It goes with the visit, and then nobody can open the file again.
 */
export class Proofs {
  readonly #options: ProofsOptions;
  readonly #making = new Map<CaseId, Promise<string | null>>();
  readonly #opening = new Map<string, Promise<Buffer | null>>();
  #made: number[] = [];
  #box: Box | null = null;

  constructor(options: ProofsOptions) {
    this.#options = options;
  }

  get ready(): boolean {
    return this.#box !== null;
  }

  async look(): Promise<void> {
    this.#box = await this.#options.findBox().catch(() => null);
  }

  /** What stands in the link to it, if there is one. */
  of(caseId: CaseId): string | null {
    const row = this.#options.db.prepare("SELECT id FROM proofs WHERE case_id = ?").get(caseId);
    return row ? String(row["id"]) : null;
  }

  /** Null when it can’t be done right now. Asking twice gives the same one. */
  async make(view: CaseView): Promise<string | null> {
    const there = this.of(view.id);
    if (there) return there;
    const making = this.#making.get(view.id) ?? this.#make(view);
    this.#making.set(view.id, making);
    return making.finally(() => this.#making.delete(view.id));
  }

  /** From here on, nobody can open it any more. */
  takeBack(caseId: CaseId): void {
    this.#options.db.prepare("DELETE FROM proofs WHERE case_id = ?").run(caseId);
  }

  /** Null if there is no such link, or no such part. */
  async open(id: string, part: ProofPart): Promise<Buffer | null> {
    // Many people opening the same one at once take no more memory than one.
    const which = `${id} ${part}`;
    const opening = this.#opening.get(which) ?? this.#open(id, part);
    this.#opening.set(which, opening);
    return opening.finally(() => this.#opening.delete(which));
  }

  async #open(id: string, part: ProofPart): Promise<Buffer | null> {
    const row = this.#options.db.prepare("SELECT key, pdf, film FROM proofs WHERE id = ?").get(id);
    const file = row?.[part];
    if (!row || typeof file !== "string" || !(row["key"] instanceof Uint8Array)) return null;
    if (!this.#box) await this.look();
    if (!this.#box) throw new Error("Box is not connected");
    return unlock(await this.#box.get(file), row["key"], part);
  }

  async #make(view: CaseView): Promise<string | null> {
    const { db, store, files, log, site } = this.#options;
    const box = this.#box;
    this.#made = this.#made.filter((at) => at > Date.now() - HOUR_MS);
    if (!box || this.#made.length >= MOST_PER_HOUR) return null;
    this.#made.push(Date.now());
    try {
      const evidence = view.runs.flatMap((run) => store.evidence(run.id));
      const read = async (wanted: string | undefined) => {
        const item = evidence.find((one) => one.id === wanted);
        return item ? files.get(item.sha256).catch(() => null) : null;
      };
      const film = await read(view.runs.at(-1)?.media.find(({ kind }) => kind === "video")?.id);
      const withFilm = film && film.length <= MOST_BYTES ? film : null;
      const id = randomBytes(16).toString("base64url");
      const link = withFilm ? `${site}/proof/${id}/film` : null;
      const pdf = await evidencePdf(view, read, link);
      if (!pdf) return null;
      const key = newKey();
      // What Box sees says nothing about the visit.
      const name = `${new Date().toISOString().slice(0, 10)} ${randomBytes(6).toString("hex")}`;
      const [pdfFile, filmFile] = await Promise.all([
        box.put(`${name}.locked`, lock(pdf, key, "pdf")),
        withFilm && box.put(`${name} film.locked`, lock(withFilm, key, "film")),
      ]);
      db.prepare(
        "INSERT INTO proofs (id, case_id, key, pdf, film, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      ).run(id, view.id, key, pdfFile, filmFile, Date.now());
      return id;
    } catch (error) {
      log.warn(`No evidence file was made: ${String(error)}`);
      return null;
    }
  }
}
