import { createHash, randomBytes } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { CaseId } from "@stunt-double/shared";
import type { Log } from "../log.ts";
import type { FoundSignal } from "../signals/from-visit.ts";
import { Fingerprint, sharedTraits, type Trait, vectorOf } from "./fingerprint.ts";
import type { ScamIndex } from "./pinecone.ts";

const ALIKE: Record<Trait, string> = {
  words: "used the same words",
  order: "asked for the same things in the same order",
  pages: "had pages with the same names",
};

export interface Sighting {
  caseId: CaseId;
  /** Where it was. Only a code of it is kept. */
  host: string;
  practice: boolean;
  print: Fingerprint;
}

export interface FingerprintsOptions {
  db: DatabaseSync;
  log: Log;
  /** Finds the search index outside, or null while there is none. It is only there to be faster. */
  findIndex?: () => Promise<ScamIndex | null>;
}

const code = (host: string) => createHash("sha256").update(host).digest("base64url").slice(0, 16);
const AT_ONCE = 100;

/** The fingerprints of scams we are sure about, to recognise the next copy by. */
export class Fingerprints {
  readonly #options: FingerprintsOptions;
  #index: ScamIndex | null = null;

  constructor(options: FingerprintsOptions) {
    this.#options = options;
  }

  keep({ caseId, host, practice, print }: Sighting): void {
    this.#options.db
      .prepare(
        `INSERT INTO fingerprints (case_id, id, practice, site, print) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (case_id) DO UPDATE SET site = excluded.site, print = excluded.print, indexed = 0`,
      )
      .run(
        caseId,
        randomBytes(16).toString("base64url"),
        Number(practice),
        code(host),
        JSON.stringify(print),
      );
  }

  /** Says so when this looks like a scam from an earlier visit. It never says whose visit. */
  async recognise(sighting: Sighting): Promise<FoundSignal | null> {
    const { host, print } = sighting;
    const sites = new Set<string>();
    let best: Trait[] = [];
    for (const { site, print: earlier } of await this.#candidates(sighting)) {
      const traits = sharedTraits(print, earlier);
      if (traits.length === 0) continue;
      sites.add(site);
      if (traits.length > best.length) best = traits;
    }
    if (best.length === 0) return null;
    sites.delete(code(host));
    const where =
      sites.size === 0
        ? "on this very site"
        : sites.size === 1
          ? "at another address"
          : `at ${sites.size} other addresses`;
    const alike = best.map((trait) => ALIKE[trait]);
    const last = alike.pop() ?? "";
    return {
      kind: "seen_before",
      state: "warning",
      summary: `We’ve seen this trick before, ${where}. It ${alike.length > 0 ? `${alike.join(", ")} and ` : ""}${last}.`,
      source: "Earlier visits",
      stepId: null,
    };
  }

  /** The earlier ones worth a closer look: what the index finds, or simply all of them. */
  async #candidates({ caseId, practice, print }: Sighting) {
    const { db, log } = this.#options;
    const near = await this.#index?.near(vectorOf(print), practice).catch((error: unknown) => {
      log.warn(`Compared every fingerprint, because the search index failed: ${String(error)}`);
      return undefined;
    });
    return db
      .prepare(
        "SELECT id, site, print, indexed FROM fingerprints WHERE practice = ? AND case_id <> ?",
      )
      .all(Number(practice), caseId)
      .filter(({ id, indexed }) => !near || indexed === 0 || near.includes(String(id)))
      .map((row) => ({
        site: String(row["site"]),
        print: Fingerprint.parse(JSON.parse(String(row["print"]))),
      }));
  }

  /** Brings the search index up to date, if there is one. What fails is tried again next time. */
  async sync(): Promise<void> {
    const { db, log, findIndex } = this.#options;
    try {
      this.#index ??= (await findIndex?.()) ?? null;
      if (!this.#index) return;
      for (const practice of [false, true]) {
        const gone = db
          .prepare("SELECT id FROM fingerprints_gone WHERE practice = ? LIMIT ?")
          .all(Number(practice), AT_ONCE)
          .map(({ id }) => String(id));
        if (gone.length > 0) await this.#index.remove(gone, practice);
        for (const id of gone) db.prepare("DELETE FROM fingerprints_gone WHERE id = ?").run(id);

        const fresh = db
          .prepare("SELECT id, print FROM fingerprints WHERE practice = ? AND indexed = 0 LIMIT ?")
          .all(Number(practice), AT_ONCE)
          .map((row) => ({
            id: String(row["id"]),
            values: vectorOf(Fingerprint.parse(JSON.parse(String(row["print"])))),
          }));
        if (fresh.length > 0) await this.#index.add(fresh, practice);
        for (const { id } of fresh) {
          // Deleted while it was on its way: then it has to go again.
          const { changes } = db
            .prepare("UPDATE fingerprints SET indexed = 1 WHERE id = ?")
            .run(id);
          if (Number(changes) === 0)
            db.prepare("INSERT OR IGNORE INTO fingerprints_gone (id, practice) VALUES (?, ?)").run(
              id,
              Number(practice),
            );
        }
      }
    } catch (error) {
      this.#index = null;
      log.warn(`The search index is not up to date: ${String(error)}`);
    }
  }
}
