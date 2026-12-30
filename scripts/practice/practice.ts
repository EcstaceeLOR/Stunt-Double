// Runs the whole product on this computer, against our own practice sites. Costs nothing.
//   npm run build && npm run practice          then open the address it prints
// Set PUPPET_BROWSER=chrome to use the Chrome that is already installed.
import { setTimeout as sleep } from "node:timers/promises";
import { join } from "node:path";
import { serve } from "@hono/node-server";
import { RANGE_SITES } from "@stunt-double/range";
import { practiceAddress } from "@stunt-double/shared/practice";
import { simpleVisitor } from "../../apps/server/src/agent/habits.ts";
import { assemble } from "../../apps/server/src/assemble.ts";
import { createLog } from "../../apps/server/src/log.ts";
import { plainVerdict } from "../../apps/server/src/verdict/rules.ts";
import { LocalDoubles } from "./local-doubles.ts";

const port = Number(process.env["PORT"] ?? 8080);
const stuntDouble = assemble({
  dataDir: process.env["DATA_DIR"] ?? "./data/practice",
  webDir: join(import.meta.dirname, "../../apps/web/dist"),
  doubles: new LocalDoubles(),
  atOnce: 1,
  emailDomain: "example.com",
  dailyBudgetUsd: 1,
  // Nobody else is here to be protected from you.
  limits: { perHour: 1000, perDay: 1000, networkPerHour: 1000 },
  runLimits: { steps: 25, seconds: 180 },
  log: createLog("info"),
  // Stands in for Claude with a few simple habits, and takes about as long.
  decideFor: () => {
    const decide = simpleVisitor();
    return async (look, signal) => {
      await sleep(900, undefined, { signal });
      return decide(look, signal);
    };
  },
  judge: (facts) => Promise.resolve(plainVerdict(facts)),
});
serve({ fetch: stuntDouble.app.fetch, hostname: "127.0.0.1", port }, () => {
  console.log(`Open http://127.0.0.1:${port} and try one of these:`);
  for (const { id, summary } of RANGE_SITES) console.log(`  ${practiceAddress(id)}  ${summary}`);
});
await stuntDouble.start();
