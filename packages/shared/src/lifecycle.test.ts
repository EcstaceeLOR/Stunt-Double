import { expect, test } from "vitest";
import { canMove, CaseStatus, isFinal } from "./lifecycle.ts";

test("a normal case can travel from received to ready", () => {
  const path = ["received", "checking", "queued", "running", "analysing", "ready"] as const;
  for (let i = 1; i < path.length; i++) expect(canMove(path[i - 1]!, path[i]!)).toBe(true);
});

test("a risky link can wait for confirmation, but cannot skip the check", () => {
  expect(canMove("checking", "awaiting_confirmation")).toBe(true);
  expect(canMove("awaiting_confirmation", "queued")).toBe(true);
  expect(canMove("received", "queued")).toBe(false);
});

test("finished cases never move again", () => {
  for (const from of ["ready", "failed", "cancelled"] as const) {
    expect(isFinal(from)).toBe(true);
    for (const to of CaseStatus.options) expect(canMove(from, to)).toBe(false);
  }
});

test("every unfinished case can fail or be cancelled", () => {
  for (const from of CaseStatus.options.filter((s) => !isFinal(s))) {
    expect(canMove(from, "failed")).toBe(true);
    expect(canMove(from, "cancelled")).toBe(true);
  }
});
