// Turns a visit into a case for `npm run eval`. Download the visit from its page and unzip it first.
//   npm run eval:add -- <folder of the visit> <scam|harmless|unclear> "<how we know what it is>"
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { PuppetEvent } from "@stunt-double/shared";
import { z } from "zod";
import { checkLink } from "../../apps/server/src/links/check-link.ts";
import { hidePersonal } from "../../apps/server/src/privacy/hide-personal.ts";
import { Label, SAVED, SavedCase } from "./cases.ts";

const [folder, label, source] = parseArgs({ allowPositionals: true }).positionals;
if (!folder || !source || !Label.safeParse(label).success)
  throw new Error('Use it like this: npm run eval:add -- <folder> <scam|harmless|unclear> "<why>"');

const read = (name: string): unknown => JSON.parse(readFileSync(join(folder, name), "utf8"));
const { id, url, message, runs } = z
  .looseObject({
    id: z.string(),
    url: z.string(),
    message: z.string().nullable(),
    runs: z.array(
      z.looseObject({
        steps: z.array(z.unknown()),
        files: z.array(z.object({ name: z.string(), kind: z.string(), at: z.number() })),
      }),
    ),
  })
  .parse(read("visit.json"));
const run = runs.sort((a, b) => a.steps.length - b.steps.length).at(-1);
const link = checkLink(url);
if (!run || link.decision === "refuse") throw new Error("There is no visit in that folder");

const Seen = z.object({ url: z.string(), title: z.string(), text: z.string() });
const saved = SavedCase.parse({
  label,
  source,
  url: link.withoutPersonalDetails ?? link.url,
  message: message && hidePersonal(message),
  visit: {
    reason: run["stopReason"],
    persona: run["persona"],
    steps: run.steps,
    pages: run.files
      .filter(({ kind }) => kind === "page_text")
      .map(({ name, at }) => ({ ...Seen.parse(read(name)), at })),
    events: run.files
      .filter(({ kind }) => kind === "events")
      .flatMap(({ name }) => z.array(PuppetEvent).parse(read(name))),
  },
});
const file = join(SAVED, `${link.site.replaceAll(".", "-")}-${id.slice(-6)}.json`);
writeFileSync(file, `${JSON.stringify(saved, null, 2)}\n`);
console.log(
  `Saved ${file}\nRead it before you commit it. Nothing in it should be about a real person.`,
);
