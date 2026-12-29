import { resolve } from "node:path";
import { z } from "zod";

const Env = z.object({
  HOST: z.string().min(1).default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  PUBLIC_URL: z.url({ protocol: /^https?$/ }).default("http://localhost:8080"),
  DATA_DIR: z.string().min(1).default("./data"),
  PERSONA_EMAIL_DOMAIN: z.hostname().default("example.com"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
});

export interface Config {
  host: string;
  port: number;
  publicUrl: URL;
  dataDir: string;
  personaEmailDomain: string;
  logLevel: "debug" | "info" | "warn" | "error";
}

export class ConfigError extends Error {
  override name = "ConfigError";
}

/** Reads settings once at startup. Reports every problem together, and never echoes the values. */
export function loadConfig(env: Record<string, string | undefined>): Config {
  const set = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ""));
  const parsed = Env.safeParse(set);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    throw new ConfigError(`Settings need attention:\n- ${problems.join("\n- ")}`);
  }
  const { HOST, PORT, PUBLIC_URL, DATA_DIR, PERSONA_EMAIL_DOMAIN, LOG_LEVEL } = parsed.data;
  return {
    host: HOST,
    port: PORT,
    publicUrl: new URL(PUBLIC_URL),
    dataDir: resolve(DATA_DIR),
    personaEmailDomain: PERSONA_EMAIL_DOMAIN,
    logLevel: LOG_LEVEL,
  };
}
