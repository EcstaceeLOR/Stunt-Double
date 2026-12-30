import { createHmac } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { CaseId, isFinal } from "@stunt-double/shared";
import { checkLink, findLinks } from "../links/check-link.ts";
import { type Gate, targetOf } from "../limits/gate.ts";
import type { Visitor } from "../limits/visitor.ts";
import type { Log } from "../log.ts";
import { onlyThePicture } from "../pictures/read-picture.ts";
import { forget } from "../privacy/forget.ts";
import { viewOf } from "../runs/case-view.ts";
import type { RunQueue } from "../runs/run-queue.ts";
import { sharedVisit } from "../sharing/redact.ts";
import type { ShareStore } from "../sharing/share-store.ts";
import type { CaseStore } from "../store/case-store.ts";
import type { EvidenceFiles } from "../store/evidence-files.ts";
import { type Letter, type Mailbox, MOST_BYTES, type PostOffice } from "./agentmail.ts";
import {
  askFirstLetter,
  deletedLetter,
  failedLetter,
  nothingToOpenLetter,
  refusedLetter,
  verdictLetter,
  type Words,
} from "./letters.ts";
import {
  crowdOf,
  filesIn,
  linksIn,
  messageIn,
  pictureIn,
  senderOf,
  wantsDeleting,
} from "./reading.ts";

export interface MailroomOptions {
  db: DatabaseSync;
  store: CaseStore;
  files: EvidenceFiles;
  gate: Gate;
  queue: RunQueue;
  shares: ShareStore;
  log: Log;
  keepDays: number;
  /** The address of this site. */
  site: string;
  /** Turns email addresses into codes that nobody else can make. */
  secret: string;
  /** Null as long as no mail service is connected. */
  findPost: () => Promise<PostOffice | null>;
  /** The account that signs in with this address. Without accounts, nobody has one. */
  accountOf?: (email: string) => string | null;
  readPicture?: (picture: Uint8Array) => Promise<string>;
  now?: () => number;
}

const DAY_MS = 24 * 60 * 60_000;
/** Our answers have certainly left by then. */
const SENT_MS = 10 * 60_000;

/**
 * Takes in forwarded emails, sends Doubles for them and answers. An email stays with the mail
 * service until it is answered, so nothing is lost if the server stops halfway.
 */
export class Mailroom {
  readonly #options: MailroomOptions;
  #front: Mailbox | undefined;
  #going: Promise<void> | undefined;
  #again = false;

  constructor(options: MailroomOptions) {
    this.#options = options;
  }

  /** Where to forward emails to, once that is known. */
  get address(): string | null {
    return this.#front?.address ?? null;
  }

  /** How the visits of an email address are known. Nobody can turn it back into the address. */
  visitorId(email: string): string {
    const code = createHmac("sha256", this.#options.secret).update(email.toLowerCase());
    return `mail-${code.digest("base64url")}`;
  }

  /** Looks for new emails. Asking again meanwhile only makes it look once more. */
  check(): Promise<void> {
    this.#again = true;
    this.#going ??= this.#look().finally(() => {
      this.#going = undefined;
    });
    return this.#going;
  }

  /** A visit is over. If it came by email, somebody is waiting for the answer. */
  caseOver(id: CaseId): void {
    const { db } = this.#options;
    if (db.prepare("SELECT 1 FROM mails WHERE case_id = ?").get(id)) void this.check();
  }

  async #look(): Promise<void> {
    const { log, findPost } = this.#options;
    while (this.#again) {
      this.#again = false;
      try {
        this.#front ??= await (await findPost())?.front();
        if (this.#front) await this.#empty(this.#front);
      } catch (error) {
        log.warn(`The emails could not be fetched: ${String(error)}`);
      }
    }
  }

  async #empty(box: Mailbox): Promise<void> {
    const { db, log, now = Date.now } = this.#options;
    const found = await box.list();
    for (const { id, at, sent } of found) {
      try {
        if (!sent) await this.#take(box, id);
        else if (at < now() - SENT_MS) await box.remove(id);
      } catch (error) {
        log.warn(`An email has to wait: ${String(error)}`);
      }
    }
    // Deleted visits, once their email is gone as well.
    const left = JSON.stringify(found.map(({ id }) => id));
    db.prepare(
      "DELETE FROM mails WHERE case_id IS NULL AND id NOT IN (SELECT value FROM json_each(?))",
    ).run(left);
  }

  async #take(box: Mailbox, id: string): Promise<void> {
    const { db, store, log } = this.#options;
    const known = db.prepare("SELECT case_id, answer_id FROM mails WHERE id = ?").get(id);
    const caseId = known?.["case_id"] ? CaseId.parse(known["case_id"]) : null;
    if (caseId && !known?.["answer_id"] && !isFinal(store.getCase(caseId).status)) return;
    // Its visit was deleted, or it was answered already.
    if (known && (!caseId || known["answer_id"])) {
      await box.remove(id);
      return;
    }
    const letter = await box.read(id);
    if (!letter) return;
    const from = senderOf(letter, box.address);
    if ("ignored" in from) {
      log.info(`Threw away an email, because ${from.ignored}.`);
      await box.remove(id);
      return;
    }
    const answer = caseId
      ? this.#report(caseId, letter)
      : ((await this.#delete(letter, from.sender)) ?? (await this.#send(letter, from.sender)));
    if (!answer) return;
    const answerId = await box.answer(id, { to: from.sender, ...answer });
    if (caseId) db.prepare("UPDATE mails SET answer_id = ? WHERE id = ?").run(answerId ?? id, id);
    await box.remove(id);
  }

  #visitor(sender: string): Visitor {
    const { accountOf } = this.#options;
    const account = accountOf?.(sender) ?? null;
    return {
      id: account ?? this.visitorId(sender),
      network: this.visitorId(crowdOf(sender)),
      guest: accountOf !== undefined && account === null,
    };
  }

  /** What to answer straight away. Null if a Double has set off, or if the email has to wait. */
  async #send(letter: Letter, sender: string): Promise<Words | null> {
    const { store, gate, queue, site, db } = this.#options;
    const visitor = this.#visitor(sender);
    let message = letter.answers.some((id) => this.#answered(id))
      ? letter.newText
      : messageIn(letter);
    let links = letter.newText === message ? findLinks(message) : linksIn(letter, site);
    if (links.length === 0) {
      message = await this.#readPicture(letter, visitor);
      links = findLinks(message);
    }
    const [url] = links;
    if (!url) return nothingToOpenLetter(filesIn(letter));
    const link = checkLink(url);
    if (link.decision === "refuse") return refusedLetter(link.message, site);
    if (link.decision === "ask") return askFirstLetter(link.host, site);
    const no = gate.refuse(visitor, link);
    // It stays in the mailbox and gets its turn later.
    if (no?.error === "one_at_a_time" || no?.error === "paused") return null;
    if (no) return refusedLetter(no.message, site);
    const { id } = store.createCase({ url, message, visitor, target: targetOf(link) });
    db.prepare("INSERT INTO mails (id, case_id) VALUES (?, ?)").run(letter.id, id);
    store.moveCase(id, "checking");
    store.moveCase(id, "queued");
    queue.start();
    return null;
  }

  async #readPicture(letter: Letter, visitor: Visitor): Promise<string> {
    const { readPicture, gate, log } = this.#options;
    const file = pictureIn(letter, MOST_BYTES);
    if (!file || !readPicture || !this.#front || gate.refusePicture(visitor)) return "";
    try {
      const picture = onlyThePicture(await this.#front.file(letter.id, file.id));
      return picture ? await readPicture(picture) : "";
    } catch (error) {
      log.warn(`A picture in an email could not be read: ${String(error)}`);
      return "";
    }
  }

  #answered(answerId: string): CaseId | null {
    const row = this.#options.db
      .prepare("SELECT case_id FROM mails WHERE answer_id = ? AND case_id IS NOT NULL")
      .get(answerId);
    return row ? CaseId.parse(row["case_id"]) : null;
  }

  /** Only for whoever sent the email that the visit was made for. */
  async #delete(letter: Letter, sender: string): Promise<Words | null> {
    const { store, files } = this.#options;
    if (!wantsDeleting(letter)) return null;
    for (const answerId of letter.answers) {
      const id = this.#answered(answerId);
      if (id && store.isBy(id, this.#visitor(sender).id) && (await forget({ store, files }, id)))
        return deletedLetter();
    }
    return null;
  }

  #report(id: CaseId, letter: Letter): Words {
    const { store, shares, site, keepDays, now = Date.now } = this.#options;
    if (!store.verdict(id)) return failedLetter(store.getCase(id).failureReason, site, keepDays);
    const share = shares.of(id) ?? shares.make(id, now() + keepDays * DAY_MS);
    return verdictLetter(sharedVisit(viewOf(this.#options)(id)), {
      film: `${site}/s/${share.id}`,
      otherLinks: Math.max(0, linksIn(letter, site).length - 1),
      files: filesIn(letter),
      keepDays,
    });
  }
}
