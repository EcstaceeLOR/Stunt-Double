import { existsSync } from "node:fs";
import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";

if (existsSync(".env")) process.loadEnvFile(".env");
const config = loadConfig(process.env);

const server = serve({ fetch: createApp().fetch, hostname: config.host, port: config.port });

function shutdown(): void {
  server.close(() => process.exit(0));
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
