// Builds the clean computer that every Double is copied from, and lets Home copy it.
// Does nothing if both are up to date.
//   npm run fly:template
import { createHash } from "node:crypto";
import { SpritesApi } from "@stunt-double/shared/sprites";
import { git, noteUnsaved } from "./git.ts";
import { handOver } from "./hand-over.ts";
import { borrowPass, mintToken } from "./pass.ts";
import { setUpTemplate } from "./set-up-template.ts";

/** All a Double gets of this project. */
const CONTENTS = [
  "package.json",
  "package-lock.json",
  "packages/puppet",
  "packages/range",
  "packages/shared",
];
/** A change to any of these calls for a new template. */
const MATTERS = [...CONTENTS, "scripts/fly/set-up-template.ts"];

const [fingerprints, pass] = await Promise.all([
  git("rev-parse", ...MATTERS.map((path) => `HEAD:${path}`)),
  borrowPass(),
  noteUnsaved(),
]);

const api = new SpritesApi({ token: pass });
const say = (line: string) => {
  console.log(line);
};
const checkpoint = await setUpTemplate({
  api,
  version: createHash("sha256").update(fingerprints).digest("hex").slice(0, 12),
  pack: () => git("archive", "--format=tar.gz", "HEAD", ...CONTENTS),
  say,
});
await handOver({ api, mint: mintToken, checkpoint, say });
