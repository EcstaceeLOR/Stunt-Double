import { tmpdir } from "node:os";
import { join } from "node:path";
import { serve } from "@hono/node-server";
import { PUPPET_PORT } from "@stunt-double/shared";
import { createPuppet } from "./app.ts";

const puppet = createPuppet({
  dir: join(tmpdir(), "stunt-double-visit"),
  sandbox: process.env["PUPPET_BROWSER_SANDBOX"] !== "off",
});
serve({ fetch: puppet.fetch, hostname: "0.0.0.0", port: PUPPET_PORT });
