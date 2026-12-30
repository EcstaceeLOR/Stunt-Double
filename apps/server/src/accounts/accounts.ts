import { createHash, randomBytes } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { transaction } from "../store/database.ts";
import type { Proven } from "./workos.ts";

export interface Account {
  id: string;
  email: string;
}

/** Signing in again after this long is a fair price for a phone that got lost. */
export const SESSION_DAYS = 30;
const DAY_MS = 24 * 60 * 60_000;

const codeOf = (cookie: string) => createHash("sha256").update(cookie).digest("base64url");

/** Who is signed in where. A visit belongs either to a browser or to an account, never to both. */
export class Accounts {
  readonly #db: DatabaseSync;
  readonly #now: () => number;

  constructor(db: DatabaseSync, now: () => number = Date.now) {
    this.#db = db;
    this.#now = now;
  }

  /**
   * Signs somebody in and gives back the cookie for their browser. Whatever they did `before`, as
   * somebody without an account, moves into it and can’t be reached without it any more.
   */
  enter(person: Proven, before: string[]): string {
    const cookie = randomBytes(32).toString("base64url");
    const now = this.#now();
    transaction(this.#db, () => {
      const row = this.#db
        .prepare(
          `INSERT INTO accounts (id, provider_id, email, created_at) VALUES (?, ?, ?, ?)
           ON CONFLICT (provider_id) DO UPDATE SET email = excluded.email RETURNING id`,
        )
        .get(`account-${randomBytes(16).toString("base64url")}`, person.id, person.email, now);
      const account = String(row?.["id"]);
      this.#db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now);
      this.#db
        .prepare(
          "INSERT INTO sessions (id, account_id, provider_session, expires_at) VALUES (?, ?, ?, ?)",
        )
        .run(codeOf(cookie), account, person.session, now + SESSION_DAYS * DAY_MS);
      for (const visitor of before)
        this.#db.prepare("UPDATE cases SET visitor = ? WHERE visitor = ?").run(account, visitor);
    });
    return cookie;
  }

  /** The account that a browser is signed in to. */
  of(cookie: string | undefined): Account | null {
    if (!cookie) return null;
    const row = this.#db
      .prepare(
        `SELECT accounts.id, email FROM sessions JOIN accounts ON accounts.id = account_id
         WHERE sessions.id = ? AND expires_at > ?`,
      )
      .get(codeOf(cookie), this.#now());
    return row ? { id: String(row["id"]), email: String(row["email"]) } : null;
  }

  /** The account that is signed in to with this address, which has been checked. */
  withEmail(email: string): string | null {
    const row = this.#db
      .prepare("SELECT id FROM accounts WHERE lower(email) = lower(?) ORDER BY created_at DESC")
      .get(email);
    return row ? String(row["id"]) : null;
  }

  /** Ends the session here, whatever the browser does with its cookie. Gives back the one there. */
  leave(cookie: string): string | null {
    const row = this.#db
      .prepare("DELETE FROM sessions WHERE id = ? RETURNING provider_session")
      .get(codeOf(cookie));
    const session = row?.["provider_session"];
    return typeof session === "string" ? session : null;
  }

  /** Its visits have to be deleted first, because their files are not in the database. */
  delete(id: string): void {
    this.#db.prepare("DELETE FROM accounts WHERE id = ?").run(id);
    this.#db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  }
}
