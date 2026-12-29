import { serve } from "@hono/node-server";
import { createPuppet } from "./app.ts";

serve({ fetch: createPuppet().fetch, hostname: "0.0.0.0", port: 7070 });
