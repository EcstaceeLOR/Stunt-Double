import type { Config } from "./config.ts";

const LEVELS = ["debug", "info", "warn", "error"] as const;
export type Log = Record<(typeof LEVELS)[number], (message: string) => void>;

/** Writes one line per message. Never pass it anything a person sent or a page showed. */
export function createLog(
  least: Config["logLevel"],
  write: (line: string) => void = (line) => void process.stdout.write(line),
): Log {
  const at = (level: (typeof LEVELS)[number]) => (message: string) => {
    if (LEVELS.indexOf(level) >= LEVELS.indexOf(least))
      write(`${level.toUpperCase()} ${message.replaceAll(/\s+/g, " ")}\n`);
  };
  return { debug: at("debug"), info: at("info"), warn: at("warn"), error: at("error") };
}
