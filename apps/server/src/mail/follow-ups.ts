import type { DatabaseSync } from "node:sqlite";
import { CaseId, FollowUp, isFinal, type Watching } from "@stunt-double/shared";
import { WATCH_DAYS } from "@stunt-double/shared/outside";
import type { Log } from "../log.ts";
import type { CaseStore } from "../store/case-store.ts";
import type { PostOffice } from "./agentmail.ts";
import { filesIn, linksBehind, wordsIn } from "./reading.ts";

export interface FollowUpsOptions {
  db: DatabaseSync;
  store: CaseStore;
  log: Log;
  /** Null as long as no mail service is connected. */
  findPost: () => Promise<PostOffice | null>;
  /** Called when there is something new to show about a case. */
  changed: (id: CaseId) => void;
  now?: () => number;
}

/** AgentMail’s free plan has three mailboxes, and people forward their emails to one of them. */
const MOST_AT_ONCE = 2;
/** After that it is a flood, and nobody reads it. */
const MOST_EMAILS = 30;
const DAY_MS = 24 * 60 * 60_000;

/** Says no in words that can be shown. */
export class NoMailboxError extends Error {
  override name = "NoMailboxError";
}

/**
 * Watches what scammers do with the address they were given. It only ever receives: nothing here
 * can answer an email or open a link in one.
 */
export class FollowUps {
  readonly #options: FollowUpsOptions;
  readonly #now: () => number;
  /** One thing after the other, so that a mailbox can’t be cleared away while it is being made. */
  #line: Promise<unknown> = Promise.resolve();

  constructor(options: FollowUpsOptions) {
    this.#options = options;
    this.#now = options.now ?? Date.now;
  }

  #next<T>(work: () => Promise<T>): Promise<T> {
    const done = this.#line.then(work);
    this.#line = done.catch(() => undefined);
    return done;
  }

  #active(): { id: CaseId; address: string; until: number }[] {
    return this.#options.db
      .prepare("SELECT * FROM watches WHERE ended_at IS NULL")
      .all()
      .map((row) => ({
        id: CaseId.parse(row["case_id"]),
        address: String(row["address"]),
        until: Number(row["until"]),
      }));
  }

  /** Makes a mailbox for a visit that is about to start. */
  start(id: CaseId, username: string): Promise<void> {
    return this.#next(async () => {
      const { db, findPost } = this.#options;
      if (this.#active().length >= MOST_AT_ONCE)
        throw new NoMailboxError(
          "All our mailboxes are in use right now. One is free again in a few days.",
        );
      const post = await findPost();
      if (!post) throw new NoMailboxError("We can’t watch any mailboxes right now.");
      const { address } = await post.lend(id, username);
      db.prepare("INSERT INTO watches (case_id, address, until) VALUES (?, ?, ?)").run(
        ...[id, address, this.#now() + WATCH_DAYS * DAY_MS],
      );
    });
  }

  /** The address that the Double of this visit leaves behind, if it is a working one. */
  addressFor(id: CaseId): string | null {
    const row = this.#options.db.prepare("SELECT address FROM watches WHERE case_id = ?").get(id);
    return row ? String(row["address"]) : null;
  }

  /** If the page never took the address, the mailbox goes right away. */
  visitOver(id: CaseId): void {
    if (this.addressFor(id)) void this.check();
  }

  #wasGiven(id: CaseId): boolean {
    const { store } = this.#options;
    return store
      .runs(id)
      .some((run) => store.steps(run.id).some(({ handedOver }) => handedOver.includes("email")));
  }

  /** Ends it now. What has come so far stays with the visit, and the mailbox goes. */
  stop(id: CaseId): Promise<void> {
    this.#end(id);
    return this.check();
  }

  #end(id: CaseId): void {
    this.#options.db
      .prepare("UPDATE watches SET ended_at = ? WHERE case_id = ? AND ended_at IS NULL")
      .run(this.#now(), id);
  }

  /** What came afterwards, for whoever started the visit. */
  of(id: CaseId): Watching | null {
    const { db } = this.#options;
    const row = db.prepare("SELECT * FROM watches WHERE case_id = ?").get(id);
    if (!row) return null;
    return {
      until: Number(row["until"]),
      over: row["ended_at"] !== null,
      given: this.#wasGiven(id),
      emails: db
        .prepare("SELECT * FROM follow_ups WHERE case_id = ? ORDER BY at, rowid")
        .all(id)
        .map((email) =>
          FollowUp.parse({
            at: email["at"],
            from: email["sender"],
            subject: email["subject"],
            text: email["text"],
            links: JSON.parse(String(email["links"])) as unknown,
            files: JSON.parse(String(email["files"])) as unknown,
          }),
        ),
    };
  }

  /** Brings in new emails, ends what is over, and clears away mailboxes that nobody watches. */
  check(): Promise<void> {
    const { store, log, findPost } = this.#options;
    return this.#next(async () => {
      const post = await findPost();
      if (!post) return;
      for (const { id, address, until } of this.#active()) {
        await this.#collect(post, id, address);
        // If the page never took the address, nobody is going to write to it.
        const inVain = isFinal(store.getCase(id).status) && !this.#wasGiven(id);
        if (inVain || until <= this.#now()) this.#end(id);
      }
      const watched = new Set(this.#active().map(({ address }) => address));
      for (const address of await post.lent())
        if (!watched.has(address)) await post.takeBack(address);
    }).catch((error: unknown) => {
      log.warn(`The lent mailboxes could not be checked: ${String(error)}`);
    });
  }

  async #collect(post: PostOffice, id: CaseId, address: string): Promise<void> {
    const { db, changed } = this.#options;
    const box = post.open(address);
    let came = false;
    for (const { id: mail } of await box.list({ everything: true })) {
      const letter = await box.read(mail);
      const count = db.prepare("SELECT count(*) AS n FROM follow_ups WHERE case_id = ?").get(id);
      if (letter && Number(count?.["n"]) < MOST_EMAILS) {
        const clip = (text: string, most: number) =>
          text.replace(/\s+/g, " ").trim().slice(0, most);
        const links = JSON.stringify(linksBehind(letter).slice(0, 10));
        db.prepare(
          `INSERT OR IGNORE INTO follow_ups (id, case_id, at, sender, subject, text, links, files)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          ...[mail, id, letter.at, clip(letter.from, 200), clip(letter.subject, 200)],
          ...[wordsIn(letter).slice(0, 5000), links, JSON.stringify(filesIn(letter))],
        );
        came = true;
      }
      await box.remove(mail);
    }
    if (came) changed(id);
  }
}
