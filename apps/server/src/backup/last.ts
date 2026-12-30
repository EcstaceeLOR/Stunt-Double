import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

export const LAST_BACKUP = "last-backup.json";

const LastBackup = z.object({ at: z.number(), problem: z.string().nullable() });
/** How the last nightly backup went. */
export type LastBackup = z.infer<typeof LastBackup>;

/** Null if backups never run by themselves here. */
export function lastBackup(dataDir: string): LastBackup | null {
  try {
    return LastBackup.parse(JSON.parse(readFileSync(join(dataDir, LAST_BACKUP), "utf8")));
  } catch {
    return null;
  }
}
