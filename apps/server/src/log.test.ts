import { expect, test } from "vitest";
import { createLog } from "./log.ts";

test("only what matters enough is written, one line per message", () => {
  const lines: string[] = [];
  const log = createLog("warn", (line) => lines.push(line));
  log.info("all is well");
  log.warn("Claude is not\nconnected");
  log.error("stopped");
  expect(lines).toEqual(["WARN Claude is not connected\n", "ERROR stopped\n"]);
});
