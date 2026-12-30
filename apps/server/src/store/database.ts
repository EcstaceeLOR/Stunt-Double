import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

export interface Migration {
  version: number;
  sql: string;
}

/** The name of the database file. */
export const DATABASE = "stunt-double.db";

const MIGRATIONS_DIR = new URL("./migrations/", import.meta.url);

/**
 * Migration files are named `001_topic.sql`. A shipped file is never edited; add a new one.
 *
 * Going back to older code keeps the database as it is, so older code has to cope with what a newer
 * migration did. New tables and columns that may be empty are fine. A migration that older code
 * can’t cope with says so in its first line: `-- breaks older code`.
 */
export function loadMigrations(): Migration[] {
  const files = readdirSync(MIGRATIONS_DIR).filter((name) => name.endsWith(".sql"));
  return files
    .map((name) => ({
      version: Number.parseInt(name, 10),
      sql: readFileSync(new URL(name, MIGRATIONS_DIR), "utf8"),
    }))
    .sort((a, b) => a.version - b.version);
}

export function schemaVersion(db: DatabaseSync): number {
  return Number(db.prepare("PRAGMA user_version").get()?.["user_version"] ?? 0);
}

export function transaction<T>(db: DatabaseSync, work: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = work();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

/** Applies each missing migration in its own transaction, so a failure leaves the last good version. */
export function migrate(db: DatabaseSync, migrations: Migration[]): void {
  const current = schemaVersion(db);
  const latest = migrations.at(-1)?.version ?? 0;
  if (current > latest) {
    // Written down by the newer code, because this code can’t know what happened after it.
    const oldest = Number(db.prepare("PRAGMA application_id").get()?.["application_id"] ?? 0);
    if (oldest > 0 && latest >= oldest) return;
    throw new Error(`The database is at version ${current}, newer than this code (${latest}).`);
  }
  for (const { version, sql } of migrations.filter((m) => m.version > current)) {
    transaction(db, () => {
      db.exec(sql);
      db.exec(`PRAGMA user_version = ${version}`);
    });
  }
  const breaking = migrations.filter(({ sql }) => sql.startsWith("-- breaks older code"));
  // Nothing before the ninth was ever live, so there is no older code to go back to.
  db.exec(`PRAGMA application_id = ${breaking.at(-1)?.version ?? 9}`);
}

export function openDatabase(path: string): DatabaseSync {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  // What is deleted is written over, and not only marked as free.
  db.exec("PRAGMA secure_delete = ON;");
  migrate(db, loadMigrations());
  return db;
}
