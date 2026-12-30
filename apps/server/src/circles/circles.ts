import { createHash, randomBytes } from "node:crypto";
import type { DatabaseSync, SQLInputValue, SQLOutputValue } from "node:sqlite";
import { CaseId } from "@stunt-double/shared";
import { INVITE_DAYS, MOST_MEMBERS } from "@stunt-double/shared/circle";
import type { Log } from "../log.ts";
import type { SendPush } from "../notices/push.ts";
import type { Notice } from "../notices/notices.ts";
import { NotFoundError } from "../store/case-store.ts";
import { transaction } from "../store/database.ts";

export interface Member {
  id: string;
  circle: string;
  account: string;
  name: string;
  alerts: boolean;
}

export interface Shown {
  id: string;
  circle: string;
  caseId: CaseId;
  member: string;
  /** The name of whoever showed it. */
  from: string;
  asks: boolean;
  withMessage: boolean;
  at: number;
}

export interface Answer {
  member: string;
  from: string;
  text: string;
  at: number;
}

const DAY_MS = 24 * 60 * 60_000;
const newId = () => randomBytes(16).toString("base64url");
const codeOf = (link: string) => createHash("sha256").update(link).digest("base64url");

type Row = Record<string, SQLOutputValue>;
const toMember = (row: Row): Member => ({
  id: String(row["id"]),
  circle: String(row["circle_id"]),
  account: String(row["account_id"]),
  name: String(row["name"]),
  alerts: row["alerts"] === 1,
});
const toShown = (row: Row): Shown => ({
  id: String(row["id"]),
  circle: String(row["circle_id"]),
  caseId: CaseId.parse(row["case_id"]),
  member: String(row["member_id"]),
  from: String(row["name"]),
  asks: row["asks"] === 1,
  withMessage: row["with_message"] === 1,
  at: Number(row["at"]),
});

/** Says no in words that can be shown. */
export class CircleError extends Error {
  override name = "CircleError";
}

/**
 * Circles of people who look out for each other. Every question names the account that asks, and
 * for anybody who isn’t in the circle, nothing in it exists.
 */
export class Circles {
  readonly #db: DatabaseSync;
  readonly #push: SendPush;
  readonly #log: Log;
  readonly #now: () => number;

  constructor(options: { db: DatabaseSync; push: SendPush; log: Log; now?: () => number }) {
    this.#db = options.db;
    this.#push = options.push;
    this.#log = options.log;
    this.#now = options.now ?? Date.now;
  }

  #all(sql: string, ...values: SQLInputValue[]): Row[] {
    return this.#db.prepare(sql).all(...values);
  }
  #run(sql: string, ...values: SQLInputValue[]): number {
    return Number(this.#db.prepare(sql).run(...values).changes);
  }

  make(account: string, name: string, as: string): string {
    const id = newId();
    transaction(this.#db, () => {
      this.#run(
        "INSERT INTO circles (id, name, created_at) VALUES (?, ?, ?)",
        id,
        name,
        this.#now(),
      );
      this.#add(id, account, as);
    });
    return id;
  }

  #add(circle: string, account: string, as: string): void {
    this.#run(
      "INSERT INTO circle_members (id, circle_id, account_id, name) VALUES (?, ?, ?, ?)",
      ...[newId(), circle, account, as],
    );
  }

  /** The circles somebody is in, oldest first. */
  of(account: string): { id: string; name: string }[] {
    return this.#all(
      `SELECT circles.id, circles.name FROM circles JOIN circle_members ON circle_id = circles.id
       WHERE account_id = ? ORDER BY circle_members.rowid`,
      account,
    ).map((row) => ({ id: String(row["id"]), name: String(row["name"]) }));
  }

  /** Who is in it, the longest first. That one looks after the circle. */
  members(circle: string): Member[] {
    return this.#all("SELECT * FROM circle_members WHERE circle_id = ? ORDER BY rowid", circle).map(
      toMember,
    );
  }

  /** This account’s place in a circle, or an error that says there is no such circle. */
  place(circle: string, account: string): Member {
    const me = this.members(circle).find((member) => member.account === account);
    if (!me) throw new NotFoundError("No such circle");
    return me;
  }

  isKeeper(member: Member): boolean {
    return this.members(member.circle)[0]?.id === member.id;
  }

  #keeperIn(circle: string, account: string): Member {
    const me = this.place(circle, account);
    if (!this.isKeeper(me))
      throw new CircleError("Only the person who looks after it can do that.");
    return me;
  }

  /** A new link replaces the last one, so nobody has to remember who got which. */
  invite(circle: string, account: string): { code: string; until: number } {
    this.#keeperIn(circle, account);
    const code = newId();
    const until = this.#now() + INVITE_DAYS * DAY_MS;
    this.#run(
      "INSERT OR REPLACE INTO circle_invites (circle_id, code, expires_at) VALUES (?, ?, ?)",
      ...[circle, codeOf(code), until],
    );
    return { code, until };
  }

  stopInviting(circle: string, account: string): void {
    this.#keeperIn(circle, account);
    this.#run("DELETE FROM circle_invites WHERE circle_id = ?", circle);
  }

  invitedUntil(circle: string): number | null {
    const [row] = this.#all(
      "SELECT expires_at FROM circle_invites WHERE circle_id = ? AND expires_at > ?",
      ...[circle, this.#now()],
    );
    return row ? Number(row["expires_at"]) : null;
  }

  /** The circle that an invitation is for. */
  invitedTo(code: string): { id: string; name: string } {
    const [row] = this.#all(
      `SELECT circles.id, circles.name FROM circle_invites JOIN circles ON circles.id = circle_id
       WHERE code = ? AND expires_at > ?`,
      ...[codeOf(code), this.#now()],
    );
    if (!row) throw new NotFoundError("No such invitation");
    return { id: String(row["id"]), name: String(row["name"]) };
  }

  join(code: string, account: string, as: string): void {
    const { id } = this.invitedTo(code);
    const members = this.members(id);
    if (members.some((member) => member.account === account)) return;
    if (members.length >= MOST_MEMBERS)
      throw new CircleError(`This circle is full. It has room for ${MOST_MEMBERS} people.`);
    this.#add(id, account, as);
  }

  /** Leaves, or takes somebody out. Whatever they showed goes with them. */
  remove(circle: string, account: string, member: string): void {
    const me = this.place(circle, account);
    if (me.id !== member) this.#keeperIn(circle, account);
    transaction(this.#db, () => {
      this.#run("DELETE FROM circle_members WHERE circle_id = ? AND id = ?", circle, member);
      this.#run(
        "DELETE FROM circles WHERE id = ? AND id NOT IN (SELECT circle_id FROM circle_members)",
        circle,
      );
      // Otherwise somebody who was taken out could walk straight back in.
      this.#run("DELETE FROM circle_invites WHERE circle_id = ?", circle);
    });
  }

  /** For somebody whose account is about to go. */
  leaveAll(account: string): void {
    for (const { id } of this.of(account)) this.remove(id, account, this.place(id, account).id);
  }

  setAlerts(circle: string, account: string, on: boolean): void {
    const { id } = this.place(circle, account);
    this.#run("UPDATE circle_members SET alerts = ? WHERE id = ?", Number(on), id);
  }

  /** Shows a visit to a circle. Showing it again only changes how. */
  show(
    circle: string,
    account: string,
    caseId: CaseId,
    { asks, withMessage }: { asks: boolean; withMessage: boolean },
  ): string {
    const me = this.place(circle, account);
    const [row] = this.#all(
      `INSERT INTO circle_visits (id, circle_id, case_id, member_id, asks, with_message, at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (circle_id, case_id) DO UPDATE
       SET asks = excluded.asks, with_message = excluded.with_message RETURNING id`,
      ...[newId(), circle, caseId, me.id, Number(asks), Number(withMessage), this.#now()],
    );
    const id = String(row?.["id"]);
    void this.#tell(
      this.members(circle).filter((member) => member.id !== me.id),
      id,
      asks ? `${me.name} would like a second opinion.` : `${me.name} is showing you a visit.`,
    );
    return id;
  }

  /** Called when a visit turned out to be a scam. Only for people who switched that on. */
  scamFound(caseId: CaseId): void {
    const mine = this.#all(
      `SELECT circle_members.* FROM circle_members JOIN cases ON cases.visitor = account_id
       WHERE cases.id = ? AND alerts = 1`,
      caseId,
    ).map(toMember);
    for (const me of mine) {
      const id = newId();
      const isNew = this.#run(
        `INSERT OR IGNORE INTO circle_visits
         (id, circle_id, case_id, member_id, asks, with_message, at) VALUES (?, ?, ?, ?, 0, 0, ?)`,
        ...[id, me.circle, caseId, me.id, this.#now()],
      );
      if (isNew > 0)
        void this.#tell(
          this.members(me.circle).filter((member) => member.id !== me.id),
          id,
          `${me.name}’s Double found a scam.`,
        );
    }
  }

  /** What is on the wall of a circle, newest first. */
  wall(circle: string, account: string): Shown[] {
    this.place(circle, account);
    return this.#all(
      `SELECT circle_visits.*, name FROM circle_visits
       JOIN circle_members ON circle_members.id = member_id
       WHERE circle_visits.circle_id = ? ORDER BY at DESC, circle_visits.rowid DESC`,
      circle,
    ).map(toShown);
  }

  /** One visit on a wall, for somebody who is in that circle. */
  shown(id: string, account: string): Shown {
    const [row] = this.#all(
      `SELECT circle_visits.*, name FROM circle_visits
       JOIN circle_members ON circle_members.id = member_id WHERE circle_visits.id = ?`,
      id,
    );
    if (!row) throw new NotFoundError("No such visit");
    const found = toShown(row);
    this.place(found.circle, account);
    return found;
  }

  /** Whoever showed it takes it down again. */
  hide(id: string, account: string): void {
    const found = this.shown(id, account);
    if (this.place(found.circle, account).id !== found.member)
      throw new CircleError("Only the person who showed it can take it down.");
    this.#run("DELETE FROM circle_visits WHERE id = ?", id);
  }

  answers(visit: string): Answer[] {
    return this.#all(
      `SELECT member_id, name, text, at FROM circle_answers
       JOIN circle_members ON circle_members.id = member_id
       WHERE visit_id = ? ORDER BY circle_answers.rowid`,
      visit,
    ).map((row) => ({
      member: String(row["member_id"]),
      from: String(row["name"]),
      text: String(row["text"]),
      at: Number(row["at"]),
    }));
  }

  answer(visit: string, account: string, text: string): void {
    const found = this.shown(visit, account);
    const me = this.place(found.circle, account);
    if (this.answers(visit).length >= 100) throw new CircleError("That’s enough for one visit.");
    this.#run(
      "INSERT INTO circle_answers (id, visit_id, member_id, text, at) VALUES (?, ?, ?, ?, ?)",
      ...[newId(), visit, me.id, text, this.#now()],
    );
    if (me.id !== found.member)
      void this.#tell(
        this.members(found.circle).filter((member) => member.id === found.member),
        visit,
        `${me.name} has answered you.`,
      );
  }

  /** This browser wants to hear about the circles of an account. */
  ring(account: string, endpoint: string): void {
    this.#run(
      "INSERT OR REPLACE INTO circle_bells (endpoint, account_id) VALUES (?, ?)",
      ...[endpoint, account],
    );
  }

  async #tell(members: Member[], visit: string, title: string): Promise<void> {
    const now = this.#now();
    this.#run("DELETE FROM circle_news WHERE at < ?", now - DAY_MS);
    for (const { account } of members) {
      const bells = this.#all("SELECT endpoint FROM circle_bells WHERE account_id = ?", account);
      if (bells.length === 0) continue;
      this.#run(
        "INSERT INTO circle_news (account_id, visit_id, title, at) VALUES (?, ?, ?, ?)",
        ...[account, visit, title, now],
      );
      for (const { endpoint } of bells) {
        const sent = await this.#push(String(endpoint)).catch((error: unknown) => {
          this.#log.warn(`A circle could not be told: ${String(error)}`);
        });
        if (sent === "gone")
          this.#run("DELETE FROM circle_bells WHERE endpoint = ?", String(endpoint));
      }
    }
  }

  /** What to say to a browser that was just woken up. It says who, and never which site. */
  news(account: string): Notice | null {
    const [row] = this.#all(
      `SELECT circle_news.rowid AS n, visit_id, title FROM circle_news WHERE account_id = ?
       ORDER BY at DESC, circle_news.rowid DESC LIMIT 1`,
      account,
    );
    if (!row) return null;
    this.#run("DELETE FROM circle_news WHERE rowid = ?", Number(row["n"]));
    return {
      title: String(row["title"]),
      body: "Open it to see the film.",
      url: `/circle/${String(row["visit_id"])}`,
    };
  }
}
