import { existsSync } from "node:fs";
import { join } from "node:path";
import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { findConnection } from "./connectors.ts";
import { createLog } from "./log.ts";

if (existsSync(".env")) process.loadEnvFile(".env");
const config = loadConfig(process.env);
const log = createLog(config.logLevel);

const webDir = join(import.meta.dirname, "../../web/dist");
const app = createApp({ release: config.release, ...(existsSync(webDir) ? { webDir } : {}) });
const server = serve({ fetch: app.fetch, hostname: config.host, port: config.port }, () => {
  log.info(`Version ${config.release} is listening on port ${config.port}.`);
});

function shutdown(): void {
  server.close(() => process.exit(0));
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

// Fly sets this on a Sprite. Anywhere else there are no connectors to look for.
if (process.env["SPRITE_NAME"]) {
  const claude = await findConnection("Claude");
  if ("missing" in claude) log.warn(claude.missing);
  else log.info("Claude is connected.");
}
