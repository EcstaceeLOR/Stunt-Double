// Creates or updates the Home Sprite. Safe to run again: it only touches what differs.
//   npm run fly:home              put the last commit live
//   npm run fly:home -- --open    and let anyone open the site
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { SpritesApi } from "@stunt-double/shared/sprites";
import { borrowPass } from "./pass.ts";
import { setUpHome } from "./set-up-home.ts";

const git = async (...args: string[]) =>
  (await promisify(execFile)("git", args, { encoding: "buffer", maxBuffer: 64 * 2 ** 20 })).stdout;

const [commit, unsaved, pass] = await Promise.all([
  git("rev-parse", "--short=12", "HEAD"),
  git("status", "--porcelain"),
  borrowPass(),
]);
if (unsaved.length > 0) console.log("note     changes that are not committed are left out");

await setUpHome({
  api: new SpritesApi({ token: pass }),
  release: {
    id: commit.toString().trim(),
    pack: () => git("archive", "--format=tar.gz", "HEAD"),
  },
  open: process.argv.includes("--open"),
  say: (line) => {
    console.log(line);
  },
});
