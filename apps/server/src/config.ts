import { KEEP_DAYS } from "@stunt-double/shared/outside";
import { resolve } from "node:path";
import { z } from "zod";

const Env = z.object({
  HOST: z.string().min(1).default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  PUBLIC_URL: z.url({ protocol: /^https?$/ }).default("http://localhost:8080"),
  DATA_DIR: z.string().min(1).default("./data"),
  PERSONA_EMAIL_DOMAIN: z.hostname().default("example.com"),
  MODEL_NAME: z.string().min(1).default("claude-opus-5-6"),
  SMALL_MODEL_NAME: z.string().min(1).default("claude-haiku-5-5"),
  RUN_BUDGET_USD: z.coerce.number().positive().max(20).default(1),
  DAILY_BUDGET_USD: z.coerce.number().min(0).max(1000).default(4),
  KEEP_DAYS: z.coerce.number().int().min(1).max(3650).default(KEEP_DAYS),
  RUN_MAX_STEPS: z.coerce.number().int().min(1).max(100).default(25),
  RUN_MAX_SECONDS: z.coerce.number().int().min(10).max(1800).default(180),
  DOUBLES_AT_ONCE: z.coerce.number().int().min(1).max(20).default(1),
  DOUBLES_FILE: z.string().min(1).default("./data/doubles.json"),
  BACKUP_KEY: z
    .string()
    .regex(/^[\w-]{43}$/)
    .optional(),
  BACKUP_BUCKET: z.string().min(3).max(63).optional(),
  ALERT_WEBHOOK: z.url({ protocol: /^https$/ }).optional(),
  WORKOS_CLIENT_ID: z
    .string()
    .regex(/^client_\w+$/)
    .optional(),
  RELEASE: z.string().min(1).default("dev"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
});

export interface Config {
  host: string;
  port: number;
  publicUrl: URL;
  dataDir: string;
  personaEmailDomain: string;
  /** Writes the verdict, reads screenshots, and helps out when the small one can’t answer. */
  modelName: string;
  /** Decides every step of a visit. */
  smallModelName: string;
  runBudgetUsd: number;
  /** Once a day has cost this much, only practice visits go on. */
  dailyBudgetUsd: number;
  /** Visits are deleted after this many days. */
  keepDays: number;
  runLimits: { steps: number; seconds: number };
  /** How many Doubles there may be at once, and the file that lets Home make them. */
  doubles: { atOnce: number; accessFile: string };
  /** A chat room that is told when something needs attention. */
  alertWebhook: URL | null;
  /** Names this site to WorkOS, where people sign in. It is not a secret. */
  workosClientId: string | null;
  /** The half of the owner’s key that locks backups, and the bucket they go to every night. */
  backup: { key: string | null; bucket: string | null };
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
    smallModelName: data.SMALL_MODEL_NAME,
    runBudgetUsd: data.RUN_BUDGET_USD,
    dailyBudgetUsd: data.DAILY_BUDGET_USD,
    keepDays: data.KEEP_DAYS,
    runLimits: { steps: data.RUN_MAX_STEPS, seconds: data.RUN_MAX_SECONDS },
    doubles: { atOnce: data.DOUBLES_AT_ONCE, accessFile: resolve(data.DOUBLES_FILE) },
    alertWebhook: data.ALERT_WEBHOOK ? new URL(data.ALERT_WEBHOOK) : null,
    workosClientId: data.WORKOS_CLIENT_ID ?? null,
    backup: { key: data.BACKUP_KEY ?? null, bucket: data.BACKUP_BUCKET ?? null },
    release: data.RELEASE,
    logLevel: data.LOG_LEVEL,
  };
}
