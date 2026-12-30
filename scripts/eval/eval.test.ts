import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { plainVerdict } from "../../apps/server/src/verdict/rules.ts";
import { allCases } from "./cases.ts";
import { Baseline, compareWith, judgeAll, markOf, reportOf, type Result } from "./score.ts";

test("no scam is missed that the facts alone used to catch", async () => {
  const cases = allCases();
  for (const label of ["scam", "harmless"])
    expect(cases.filter((one) => one.label === label).length).toBeGreaterThanOrEqual(6);
  const results = await judgeAll(cases, {
    atOnce: 8,
    judge: (facts) => Promise.resolve(plainVerdict(facts)),
  });
  const before = Baseline.parse(
    JSON.parse(readFileSync(join(import.meta.dirname, "baseline.json"), "utf8")),
  );
  const { missed, newlyMissed, worse } = compareWith(before, results);
  expect({ missed, newlyMissed, worse }).toEqual({ missed: [], newlyMissed: [], worse: [] });
}, 30_000);

test("a scam that is called fine is a miss, and being careful with a scam is not a mistake", () => {
  expect(markOf("scam", "nothing_bad_this_time")).toBe("missed");
  expect(markOf("scam", "could_not_tell")).toBe("not_sure");
  expect(markOf("scam", "very_suspicious")).toBe("right");
  expect(markOf("harmless", "very_suspicious")).toBe("false_alarm");
  expect(markOf("unclear", "nothing_bad_this_time")).toBe("missed");
  expect(markOf("unclear", "could_not_tell")).toBe("right");
});

test("missed scams come first, and a new one fails the check", () => {
  const result = (id: string, more: Partial<Result>): Result => ({
    ...{ id, label: "scam", mark: "right", outcome: "scam", headline: "Hm.", ms: 10 },
    ...more,
  });
  const results = [
    result("a", {}),
    result("b", { label: "harmless", mark: "false_alarm" }),
    result("c", { mark: "missed", outcome: "nothing_bad_this_time" }),
    result("d", { mark: "missed", outcome: "nothing_bad_this_time" }),
  ];
  const comparison = compareWith({ a: "not_sure", b: "right", c: "missed" }, results);
  expect(comparison).toMatchObject({ newlyMissed: ["d"], better: ["a"], worse: ["b"] });
  const report = reportOf(results, comparison, { costUsd: 0.5, ms: 2000 });
  expect(report.startsWith("MISSED SCAMS\n  c: nothing_bad_this_time")).toBe(true);
  expect(report).toContain("Missed scams      2 of 3 (67%)");
  expect(report).toMatch(/FAILED\. .*: d$/);
});

test("a case that breaks doesn’t stop the others, and only a few run side by side", async () => {
  let going = 0;
  let most = 0;
  const [first] = allCases();
  if (!first) throw new Error("There are no cases");
  const results = await judgeAll(
    Array.from({ length: 6 }, (_, n) => ({ ...first, id: String(n) })),
    {
      atOnce: 2,
      judge: async () => {
        going += 1;
        most = Math.max(most, going);
        await new Promise((resolve) => setTimeout(resolve, 5));
        going -= 1;
        throw new Error("no credit");
      },
    },
  );
  expect(most).toBe(2);
  expect(results).toHaveLength(6);
  expect(results[0]).toMatchObject({ outcome: null, mark: "not_sure" });
});
