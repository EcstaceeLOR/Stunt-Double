import { randomBytes } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { CaseId, Share } from "@stunt-double/shared";

/** The links people made to show a visit to others. A visit has one at most. */
export class ShareStore {
  readonly #db: DatabaseSync;
  readonly #now: () => number;

  constructor(db: DatabaseSync, now: () => number = Date.now) {
    this.#db = db;
    this.#now = now;
  }

  /** A new link always replaces the old one, so nobody has to remember which ones are out there. */
  make(caseId: CaseId, expiresAt: number): Share {
    const at = this.#now();
    const share = Share.parse({ id: randomBytes(16).toString("base64url"), expiresAt });
    this.#db
      .prepare(
        "INSERT OR REPLACE INTO shares (id, case_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
      )
      .run(share.id, caseId, at, share.expiresAt);
    return share;
  }

  of(caseId: CaseId): Share | null {
    const row = this.#db
      .prepare("SELECT id, expires_at FROM shares WHERE case_id = ? AND expires_at > ?")
      .get(caseId, this.#now());
    return row ? Share.parse({ id: row["id"], expiresAt: row["expires_at"] }) : null;
  }

  /** Which case a link shows, as long as it works. */
  caseOf(id: string): CaseId | null {
    const row = this.#db
      .prepare("SELECT case_id FROM shares WHERE id = ? AND expires_at > ?")
      .get(id, this.#now());
    return row ? CaseId.parse(row["case_id"]) : null;
  }

  stop(caseId: CaseId): void {
    this.#db.prepare("DELETE FROM shares WHERE case_id = ?").run(caseId);
  }
}
