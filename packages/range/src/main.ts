import { randomBytes } from "node:crypto";
import { serve } from "@hono/node-server";
import { createRange } from "./app.ts";
import { issuePass } from "./pass.ts";
import { RANGE_SITES } from "./sites.ts";

// For trying the practice sites by hand: npm run start -w @stunt-double/range
const passSecret = randomBytes(32).toString("hex");
const port = 8090;
serve({ fetch: createRange({ passSecret }).fetch, hostname: "127.0.0.1", port }, () => {
  const pass = issuePass(passSecret);
  const list = RANGE_SITES.map((site) => `http://localhost:${port}/${site.id}/?pass=${pass}`);
  process.stdout.write(`${list.join("\n")}\n`);
});
