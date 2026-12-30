// Puts a backup in the place of everything that is on Home now.
//   npm run fly:restore -- data/backups/<file>.sealed         says what is in it, and changes nothing
//   npm run fly:restore -- data/backups/<file>.sealed --yes   does it
import { readFile, rm } from "node:fs/promises";
import { parseArgs } from "node:util";
import { HOME, SpritesApi } from "@stunt-double/shared/sprites";
import { RESTORE_FILE, unpack } from "../../apps/server/src/backup/archive.ts";
import { unseal } from "../../apps/server/src/backup/seal.ts";
import { KEY_FILE, loadKey } from "./backup-key.ts";
import { borrowPass } from "./pass.ts";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { yes: { type: "boolean", default: false } },
});
const [file] = positionals;
const key = loadKey();
if (!file) throw new Error("Say which backup: npm run fly:restore -- <file>");
if (!key) throw new Error(`The key that opens backups is not at ${KEY_FILE}`);

const [archive, desk] = [`${file}.tar.gz`, `${file}.check`];
try {
  await unseal(file, archive, key);
  const { visits, films } = await unpack(archive, desk);
  console.log(`This backup has ${visits} visits and ${films} pictures and films.`);
  if (values.yes) await restore(archive);
  else
    console.log(
      "Nothing has changed yet. Visits made since the backup will be gone, and visits people deleted since then will be back. Add --yes to go ahead.",
    );
} finally {
  await rm(archive, { force: true });
  await rm(desk, { recursive: true, force: true });
}

async function restore(from: string): Promise<void> {
  const api = new SpritesApi({ token: await borrowPass() });
  const there = `/home/sprite/data/${RESTORE_FILE}`;
  await api.writeFile(HOME.name, `${there}.arriving`, await readFile(from), "0600");
  await api.run(HOME.name, `mv ${there}.arriving ${there}`);
  await api.restartService(HOME.name, "http");
  const taken = `for i in $(seq 60); do [ -e ${there} ] || { curl -fsS -m 2 http://127.0.0.1:8080/healthz && exit 0; }; sleep 1; done; exit 1`;
  await api.run(HOME.name, taken, 90_000);
  const refused = await api.run(HOME.name, `[ -e ${there}.refused ] && echo yes || true`);
  if (refused.trim()) throw new Error("Home refused the backup, and nothing changed. See its log.");
  console.log("Done. What was there before stays on Home for one day, in data/before-restore.");
}
