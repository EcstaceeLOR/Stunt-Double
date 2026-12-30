// Creates or updates the Home Sprite. Safe to run again: it only touches what differs.
//   npm run fly:home              put the last commit live
//   npm run fly:home -- --open    and let anyone open the site
//   npm run fly:home -- --back    go back to the version before this one, and keep all visits
// A few settings, such as DAILY_BUDGET_USD, are taken from .env and stay until they are changed.
import { existsSync } from "node:fs";
import { SpritesApi } from "@stunt-double/shared/sprites";
import { loadKey, lockOf } from "./backup-key.ts";
import { git, noteUnsaved } from "./git.ts";
import { borrowPass } from "./pass.ts";
import { setUpHome, SETTINGS } from "./set-up-home.ts";

if (existsSync(".env")) process.loadEnvFile(".env");
const settings = Object.fromEntries(
  SETTINGS.flatMap((name) => (process.env[name] ? [[name, process.env[name]]] : [])),
);
const key = loadKey();
if (key) settings["BACKUP_KEY"] = lockOf(key);

const [commit, pass] = await Promise.all([
  git("rev-parse", "--short=12", "HEAD"),
  borrowPass(),
  noteUnsaved(),
]);

await setUpHome({
  api: new SpritesApi({ token: pass }),
  release: {
    id: commit.toString().trim(),
    pack: () => git("archive", "--format=tar.gz", "HEAD"),
  },
  open: process.argv.includes("--open"),
  back: process.argv.includes("--back"),
  settings,
  say: (line) => {
    console.log(line);
  },
});
