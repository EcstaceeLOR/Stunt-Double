import { SITE_ADDRESS } from "@stunt-double/shared/site-address";
import type { Config } from "./config.ts";
import { hidePersonal } from "./privacy/hide-personal.ts";

const LEVELS = ["debug", "info", "warn", "error"] as const;
type Facts = Record<string, string | number | boolean | null>;
/** `facts` are written behind the message as name=value, so they can be searched for. */
export type Log = Record<(typeof LEVELS)[number], (message: string, facts?: Facts) => void>;

/** Services of our own, whose addresses say nothing about anyone. */
const OURS =
  /(^|[/.])(fly\.io|sprites\.(dev|app)|sprite\.internal|anthropic\.com|claude\.com|deepgram\.com)(?![\w.-])/i;
/** Codes such as "invalid_request_error". Anything else in quotes may come from a page. */
const CODE = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;

/**
 * Takes out whatever may have come from a person or a page. Errors like to repeat what they were
 * given, so this is done to every line and never left to whoever writes one.
 */
const cleaned = (text: string): string =>
  hidePersonal(
    text
      .replace(/"((?:[^"\\]|\\.)*)"|“([^”]*)”/g, (all, plain?: string) =>
        plain !== undefined && CODE.test(plain) ? all : '"…"',
      )
      .replace(SITE_ADDRESS, (address) => (OURS.test(address) ? address : "[address]")),
  ).replaceAll(/\s+/g, " ");

export function createLog(
  least: Config["logLevel"],
  write: (line: string) => void = (line) => void process.stdout.write(line),
): Log {
  const at =
    (level: (typeof LEVELS)[number]) =>
    (message: string, facts: Facts = {}) => {
      if (LEVELS.indexOf(level) < LEVELS.indexOf(least)) return;
      const about = Object.entries(facts)
        .filter(([, value]) => value !== null)
        .map(([name, value]) => ` ${name}=${cleaned(String(value)).replaceAll(" ", "_")}`);
      write(`${level.toUpperCase()} ${cleaned(message)}${about.join("")}\n`);
    };
  return { debug: at("debug"), info: at("info"), warn: at("warn"), error: at("error") };
}
