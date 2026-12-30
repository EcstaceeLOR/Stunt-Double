// Measures how often the verdict is right, on cases we know the answer to.
//   npm run eval                        judged from the facts alone. Free, and done in seconds
//   npm run eval -- --claude            Claude writes the verdicts. Costs money, see --budget
//   npm run eval -- --claude --visits   and Claude makes the visits as well
//   --budget 0.5     the most to spend, in US dollars (1 if left out)
//   --at-once 4      how many cases to judge side by side
//   --only trap/     only cases whose name starts like this
//   --save           remember this result, to compare the next one with
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { decideWith } from "../../apps/server/src/agent/decision.ts";
import { Budget } from "../../apps/server/src/model/budget.ts";
import { ModelClient } from "../../apps/server/src/model/model-client.ts";
import { judge } from "../../apps/server/src/verdict/judge.ts";
import { plainVerdict } from "../../apps/server/src/verdict/rules.ts";
import { allCases } from "./cases.ts";
import { Baseline, compareWith, judgeAll, reportOf, toBaseline } from "./score.ts";

const { values: asked } = parseArgs({
  options: {
    claude: { type: "boolean", default: false },
    visits: { type: "boolean", default: false },
    budget: { type: "string", default: "1" },
    "at-once": { type: "string", default: "4" },
    only: { type: "string", default: "" },
    save: { type: "boolean", default: false },
  },
});
if (existsSync(".env")) process.loadEnvFile(".env");

// One purse for everything, so a run can never cost more than what was agreed to.
const budget = new Budget(Number(asked.budget));
const context = { runId: null, budget };
const model = new ModelClient({
  model: process.env["MODEL_NAME"] ?? "claude-opus-5-6",
  smallModel: process.env["SMALL_MODEL_NAME"] ?? "claude-haiku-5-5",
  onCall: () => undefined,
});

const cases = allCases().filter(({ id }) => id.startsWith(asked.only));
if (cases.length === 0) throw new Error(`No case has a name that starts with ${asked.only}`);
if (asked.claude) console.log(`This may cost up to $${asked.budget}.\n`);

const started = performance.now();
const results = await judgeAll(cases, {
  atOnce: Math.max(1, Number(asked["at-once"])),
  judge: asked.claude
    ? (facts) => judge(model, context, { ...facts, language: "en" })
    : (facts) => Promise.resolve(plainVerdict(facts)),
  ...(asked.claude && asked.visits ? { decide: () => decideWith(model, context) } : {}),
  onResult: ({ mark }) =>
    process.stdout.write({ right: ".", not_sure: "?", false_alarm: "!", missed: "X" }[mark]),
});
console.log("\n");

const file = join(import.meta.dirname, asked.claude ? "baseline-claude.json" : "baseline.json");
const before = existsSync(file) ? Baseline.parse(JSON.parse(readFileSync(file, "utf8"))) : {};
const comparison = compareWith(before, results);
const ms = performance.now() - started;
console.log(reportOf(results, comparison, { costUsd: budget.spentUsd, ms }));

if (asked.save) {
  const kept = { ...before, ...toBaseline(results) };
  writeFileSync(file, `${JSON.stringify(kept, null, 2)}\n`);
} else if (comparison.newlyMissed.length > 0) process.exitCode = 1;
