import { expect, test, vi } from "vitest";
import { createKeepAwake } from "./keep-awake.ts";

test("holds the Sprite awake for as long as there is a visit, and no longer", () => {
  vi.useFakeTimers();
  const told: string[] = [];
  const keepAwake = createKeepAwake(
    () => undefined,
    (...args) => {
      told.push(args.join(" "));
      return Promise.resolve();
    },
  );
  keepAwake(1);
  keepAwake(2);
  expect(told).toEqual(["--for 10m"]);
  vi.advanceTimersByTime(5 * 60_000);
  expect(told).toEqual(["--for 10m", "--for 10m"]);
  keepAwake(0);
  vi.advanceTimersByTime(60 * 60_000);
  expect(told.at(-1)).toBe("--release");
  expect(told).toHaveLength(3);
  vi.useRealTimers();
});
