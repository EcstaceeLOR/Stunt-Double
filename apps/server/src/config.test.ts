import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { expect, test } from "vitest";
import { ConfigError, loadConfig } from "./config.ts";

test("works with no settings at all", () => {
  expect(loadConfig({})).toMatchObject({ host: "127.0.0.1", port: 8080, logLevel: "info" });
});

test("treats an empty value as unset", () => {
  expect(loadConfig({ PORT: "" }).port).toBe(8080);
});

test("reports every problem at once without revealing values", () => {
  const load = () => loadConfig({ PORT: "ninety-secret", PUBLIC_URL: "ftp://secret.example" });
  expect(load).toThrow(ConfigError);
  expect(load).toThrow(/PORT[\s\S]*PUBLIC_URL/);
  expect(load).not.toThrow(/secret/);
});

test(".env.example is valid as written", () => {
  const example = readFileSync(new URL("../../../.env.example", import.meta.url), "utf8");
  expect(() => loadConfig(parseEnv(example))).not.toThrow();
});
