// Brings a locked copy of every visit from Home to this computer, and checks that it opens.
//   npm run fly:backup      puts it in data/backups, and deletes copies older than a week
import { mkdir, readdir, rm, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { HOME, SpritesApi } from "@stunt-double/shared/sprites";
import { unpack } from "../../apps/server/src/backup/archive.ts";
import { unseal } from "../../apps/server/src/backup/seal.ts";
import { loadKey, lockOf, makeKey } from "./backup-key.ts";
import { borrowPass } from "./pass.ts";

const WEEK_MS = 7 * 24 * 60 * 60_000;
const folder = resolve("data/backups");
const key = loadKey() ?? makeKey();
await mkdir(folder, { recursive: true });

const api = new SpritesApi({ token: await borrowPass() });
const code = (await api.service(HOME.name, "http"))?.process?.cwd;
if (!code) throw new Error("There is no Home yet. Run npm run fly:home first.");
const there = "/home/sprite/data/for-the-owner.sealed";
await api.run(
  HOME.name,
  `cd ${code} && DATA_DIR=/home/sprite/data BACKUP_KEY=${lockOf(key)} node apps/server/src/backup/run.ts ${there}`,
  300_000,
);
const file = join(folder, `${new Date().toISOString().slice(0, 16).replace(":", "")}.sealed`);
try {
  await writeFile(file, await api.readFile(HOME.name, there), { mode: 0o600 });
} finally {
  await api.run(HOME.name, `rm -f ${there}`);
}

const [archive, desk] = [`${file}.tar.gz`, `${file}.check`];
try {
  await unseal(file, archive, key);
  const { visits, films } = await unpack(archive, desk);
  console.log(
    `${file}\nIt opens and it is complete: ${visits} visits, ${films} pictures and films.`,
  );
} finally {
  await rm(archive, { force: true });
  await rm(desk, { recursive: true, force: true });
}

// What people delete has to be gone everywhere, so no copy stays for longer than a week.
for (const name of await readdir(folder)) {
  if (!name.endsWith(".sealed")) continue;
  const old = join(folder, name);
  if ((await stat(old)).mtimeMs < Date.now() - WEEK_MS) await rm(old);
}
