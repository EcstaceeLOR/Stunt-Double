import { spawn } from "node:child_process";
import { createReadStream, existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Readable } from "node:stream";
import { DATABASE } from "../store/database.ts";
import { seal } from "./seal.ts";

const EVIDENCE = "evidence";
/** Put here by hand or by `npm run fly:restore`. The next start of the server does the rest. */
export const RESTORE_FILE = "restore.tar.gz";
/** What was there before a restore, in case the backup was the wrong one. */
export const REPLACED = "before-restore";

/** Runs the tar that every system has, in a folder. Some of them can’t take a Windows path. */
function tar(
  cwd: string,
  args: string[],
  input?: Readable,
): { output: Readable; done: Promise<void> } {
  const child = spawn("tar", args, { cwd, stdio: [input ? "pipe" : "ignore", "pipe", "pipe"] });
  let problem = "";
  child.stderr?.on("data", (chunk: Buffer) => (problem += chunk.toString()));
  if (input && child.stdin) {
    child.stdin.on("error", () => undefined);
    input.pipe(child.stdin);
  }
  const done = new Promise<void>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", (code) => {
      // Linux ends with 1 when a film was deleted while it was reading, which is not a problem.
      if (code === 0 || (code === 1 && /changed|removed/.test(problem))) resolve();
      else reject(new Error(`tar stopped with ${code}: ${problem.trim().slice(-400)}`));
    });
  });
  if (!child.stdout) throw new Error("tar can’t be read from");
  return { output: child.stdout, done };
}

/** Puts every visit and film into one locked file, while the server goes on working. */
export async function makeBackup(dataDir: string, to: string, owner: string): Promise<void> {
  await mkdir(join(dataDir, EVIDENCE), { recursive: true });
  const desk = await mkdtemp(join(dataDir, "backup-"));
  try {
    const db = new DatabaseSync(join(dataDir, DATABASE));
    try {
      // A copy from one moment. What was deleted before it is not in there, not even as leftovers.
      db.prepare("VACUUM INTO ?").run(join(desk, DATABASE));
    } finally {
      db.close();
    }
    const { output, done } = tar(desk, ["-czf", "-", DATABASE, "-C", "..", EVIDENCE]);
    const partial = `${to}.partial`;
    await Promise.all([seal(output, partial, owner), done]);
    await rename(partial, to);
  } finally {
    await rm(desk, { recursive: true, force: true });
  }
}

export interface Contents {
  visits: number;
  films: number;
}

/** Unpacks a backup and makes sure that all of it is there. */
export async function unpack(archive: string, into: string): Promise<Contents> {
  await rm(into, { recursive: true, force: true });
  await mkdir(into, { recursive: true });
  await tar(into, ["-xzf", "-"], createReadStream(archive)).done;
  const db = new DatabaseSync(join(into, DATABASE), { readOnly: true });
  try {
    const health = db.prepare("PRAGMA integrity_check").get()?.["integrity_check"];
    if (health !== "ok") throw new Error("The database in this backup is damaged");
    const files = new Set(
      (await readdir(join(into, EVIDENCE), { recursive: true, withFileTypes: true }))
        .filter((entry) => entry.isFile())
        .map(({ name }) => name),
    );
    const wanted = db.prepare("SELECT DISTINCT sha256 FROM evidence").all();
    const missing = wanted.filter(({ sha256 }) => !files.has(String(sha256))).length;
    if (missing > 0) throw new Error(`${missing} pictures are missing from this backup`);
    const visits = Number(db.prepare("SELECT count(*) AS n FROM cases").get()?.["n"]);
    return { visits, films: wanted.length };
  } finally {
    db.close();
  }
}

/**
 * If a backup was put beside the data, it takes the data's place. It has to be complete first, so a
 * damaged one changes nothing. This runs before anything is opened.
 */
export async function restoreIfAsked(dataDir: string): Promise<Contents | null> {
  const archive = join(dataDir, RESTORE_FILE);
  if (!existsSync(archive)) return null;
  const fresh = join(dataDir, "restoring");
  let contents: Contents;
  try {
    contents = await unpack(archive, fresh);
  } catch (error) {
    await rm(fresh, { recursive: true, force: true });
    await rename(archive, `${archive}.refused`);
    throw error;
  }
  const replaced = join(dataDir, REPLACED);
  await rm(replaced, { recursive: true, force: true });
  await mkdir(replaced);
  const present = [DATABASE, `${DATABASE}-wal`, `${DATABASE}-shm`, EVIDENCE];
  for (const name of present)
    if (existsSync(join(dataDir, name))) await rename(join(dataDir, name), join(replaced, name));
  for (const name of [DATABASE, EVIDENCE]) await rename(join(fresh, name), join(dataDir, name));
  await rm(fresh, { recursive: true, force: true });
  await rm(archive);
  return contents;
}

const DAY_MS = 24 * 60 * 60_000;

/** What a restore replaced is people’s visits too, so it doesn’t stay for longer than a day. */
export async function dropReplaced(dataDir: string, now = Date.now()): Promise<void> {
  for (const name of [REPLACED, `${RESTORE_FILE}.refused`]) {
    const path = join(dataDir, name);
    const found = await stat(path).catch(() => null);
    if (found && found.ctimeMs < now - DAY_MS) await rm(path, { recursive: true, force: true });
  }
}
