// Makes a backup that only the owner can open.
//   node apps/server/src/backup/run.ts <file>      puts it there. `npm run fly:backup` uses this
//   node apps/server/src/backup/run.ts --outside   puts it into Tigris, every night on Fly
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { loadConfig } from "../config.ts";
import { findConnection } from "../connectors.ts";
import { makeBackup } from "./archive.ts";
import { LAST_BACKUP, type LastBackup } from "./last.ts";
import { keepInTigris } from "./tigris.ts";

const { dataDir, backup } = loadConfig(process.env);
const [to] = process.argv.slice(2);
if (!backup.key || !to) throw new Error("This needs BACKUP_KEY and a place to put the backup");

if (to !== "--outside") await makeBackup(dataDir, to, backup.key);
else {
  const file = join(dataDir, "tonight.sealed");
  const note = (last: Omit<LastBackup, "at">) =>
    writeFile(join(dataDir, LAST_BACKUP), JSON.stringify({ at: Date.now(), ...last }));
  try {
    if (!backup.bucket) throw new Error("There is no BACKUP_BUCKET");
    const found = await findConnection("Tigris");
    if ("missing" in found) throw new Error(found.missing);
    await makeBackup(dataDir, file, backup.key);
    await keepInTigris(found.address, backup.bucket, file);
    await note({ problem: null });
  } catch (error) {
    await note({ problem: error instanceof Error ? error.message : String(error) });
    throw error;
  } finally {
    await rm(file, { force: true });
  }
}
