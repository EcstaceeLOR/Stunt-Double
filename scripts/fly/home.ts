// Creates or updates the Home Sprite. Safe to run again: it only touches what differs.
//   npm run fly:home              put the last commit live
//   npm run fly:home -- --open    and let anyone open the site
import { SpritesApi } from "@stunt-double/shared/sprites";
import { git, noteUnsaved } from "./git.ts";
import { borrowPass } from "./pass.ts";
import { setUpHome } from "./set-up-home.ts";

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
  say: (line) => {
    console.log(line);
  },
});
