import type { DatabaseSync } from "node:sqlite";
import { CaseId } from "@stunt-double/shared";
import { OUTCOME_NAMES } from "@stunt-double/shared/words";
import type { Log } from "../log.ts";
import type { CaseStore } from "../store/case-store.ts";
import type { SendPush } from "./push.ts";

export interface Notice {
  title: string;
  body: string;
  /** The page that opens when it is tapped. */
  url: string;
}

interface NoticesOptions {
  db: DatabaseSync;
  store: CaseStore;
  push: SendPush;
  /** What a browser needs before it lets us send it anything. */
  publicKey: string;
  log: Log;
}

/** A visit belongs to one browser. This only leaves room for one that got a new address. */
const MOST_BROWSERS = 3;
/** Long enough for a phone that was off for the night. */
const KEPT_MS = 24 * 60 * 60_000;

/** Tells people that a visit is over, if they asked for it. */
export class Notices {
  readonly #options: NoticesOptions;

  constructor(options: NoticesOptions) {
    this.#options = options;
  }

  get publicKey(): string {
    return this.#options.publicKey;
  }

  ask(id: CaseId, endpoint: string): void {
    this.#options.db
      .prepare(
        `INSERT OR IGNORE INTO notices (case_id, endpoint)
         SELECT ?1, ?2 WHERE (SELECT count(*) FROM notices WHERE case_id = ?1) < ?3`,
      )
      .run(id, endpoint, MOST_BROWSERS);
  }

  /** Called when a visit is over. Whoever asked is told once. */
  async tell(id: CaseId): Promise<void> {
    const { db, push, log } = this.#options;
    const asked = db
      .prepare("SELECT endpoint FROM notices WHERE case_id = ? AND sent_at IS NULL")
      .all(id);
    if (asked.length === 0) return;
    const now = Date.now();
    db.prepare("DELETE FROM notices WHERE sent_at < ?").run(now - KEPT_MS);
    db.prepare("UPDATE notices SET sent_at = ? WHERE case_id = ?").run(now, id);
    for (const { endpoint } of asked)
      await push(String(endpoint)).catch((error: unknown) => {
        log.warn(`${id}: a notification could not be sent: ${String(error)}`);
      });
  }

  /** What to say to a browser that was just woken up, about one of these cases. Only once. */
  newest(ids: CaseId[]): Notice | null {
    const { db, store } = this.#options;
    const told = db
      .prepare("SELECT case_id FROM notices WHERE sent_at IS NOT NULL ORDER BY sent_at DESC")
      .all()
      .map((row) => CaseId.parse(row["case_id"]))
      .find((id) => ids.includes(id));
    if (!told) return null;
    db.prepare("DELETE FROM notices WHERE case_id = ?").run(told);
    const verdict = store.verdict(told);
    return {
      title: verdict ? `${OUTCOME_NAMES[verdict.outcome]}.` : "The visit didn’t work.",
      // The site itself is not named, because other people can see a locked phone.
      body: verdict ? verdict.headline : "Open it to see why, and to try again.",
      url: `/case/${told}`,
    };
  }
}
