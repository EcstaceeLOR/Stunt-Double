import { resolve } from "node:path";
import { z } from "zod";

const Env = z.object({
  HOST: z.string().min(1).default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  PUBLIC_URL: z.url({ protocol: /^https?$/ }).default("http://localhost:8080"),
  DATA_DIR: z.string().min(1).default("./data"),
  PERSONA_EMAIL_DOMAIN: z.hostname().default("example.com"),
  MODEL_NAME: z.string().min(1).default("claude-opus-5-6"),
  RUN_BUDGET_USD: z.coerce.number().positive().max(20).default(1),
  RUN_MAX_STEPS: z.coerce.number().int().min(1).max(100).default(25),
  RUN_MAX_SECONDS: z.coerce.number().int().min(10).max(1800).default(180),
  RELEASE: z.string().min(1).default("dev"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
});

export interface Config {
  host: string;
  port: number;
  publicUrl: URL;
  dataDir: string;
  personaEmailDomain: string;
  modelName: string;
  runBudgetUsd: number;
  runLimits: { steps: number; seconds: number };
  /** Which version of the code is running. */
  release: string;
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
  const { data } = parsed;
  return {
    host: data.HOST,
    port: data.PORT,
    publicUrl: new URL(data.PUBLIC_URL),
    dataDir: resolve(data.DATA_DIR),
    personaEmailDomain: data.PERSONA_EMAIL_DOMAIN,
    modelName: data.MODEL_NAME,
    runBudgetUsd: data.RUN_BUDGET_USD,
    runLimits: { steps: data.RUN_MAX_STEPS, seconds: data.RUN_MAX_SECONDS },
    release: data.RELEASE,
    logLevel: data.LOG_LEVEL,
  };
}
