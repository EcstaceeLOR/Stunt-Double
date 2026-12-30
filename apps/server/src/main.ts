import { existsSync } from "node:fs";
import { join } from "node:path";
import { serve } from "@hono/node-server";
import type { CaseId } from "@stunt-double/shared";
import { decideWith } from "./agent/decision.ts";
import { createApi } from "./api.ts";
import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { findConnection } from "./connectors.ts";
import { FlyDoubles } from "./doubles/fly-doubles.ts";
import { createLog } from "./log.ts";
import { Budget } from "./model/budget.ts";
import { ModelClient } from "./model/model-client.ts";
import { CaseFeed } from "./runs/case-feed.ts";
import { createKeepAwake } from "./runs/keep-awake.ts";
import { runCase } from "./runs/run-case.ts";
import { RunQueue } from "./runs/run-queue.ts";
import { recoverInterrupted, sweepStrays } from "./runs/strays.ts";
import { CaseStore } from "./store/case-store.ts";
import { openDatabase } from "./store/database.ts";
import { EvidenceFiles } from "./store/evidence-files.ts";
import { ModelCallStore } from "./store/model-calls.ts";
import { analyse } from "./verdict/analyse.ts";
import { judge } from "./verdict/judge.ts";

if (existsSync(".env")) process.loadEnvFile(".env");
const config = loadConfig(process.env);
const log = createLog(config.logLevel);
// Fly sets this on a Sprite. Anywhere else there are no connectors to look for.
const onSprite = Boolean(process.env["SPRITE_NAME"]);

const db = openDatabase(join(config.dataDir, "stunt-double.db"));
const store = new CaseStore(db);
const files = new EvidenceFiles(join(config.dataDir, "evidence"));
const modelCalls = new ModelCallStore(db);
const feed = new CaseFeed();
const doubles = new FlyDoubles({ accessFile: config.doubles.accessFile });

let connected: ModelClient | undefined;
/** Looks again on every visit until Claude is there, so connecting it does not need a restart. */
async function findModel(): Promise<ModelClient> {
  if (connected) return connected;
  const found = onSprite ? await findConnection("Claude") : null;
  if (found && "missing" in found) log.warn(found.missing);
  const model = new ModelClient({
    model: config.modelName,
    onCall: (call) => {
      modelCalls.add(call);
    },
    // The real key stays with Fly, but the SDK will not send anything without one.
    ...(found && "address" in found ? { baseUrl: found.address, apiKey: "held-by-fly" } : {}),
  });
  if (!found || "address" in found) {
    if (found) log.info("Claude is connected.");
    connected = model;
  }
  return model;
}

const conclude = (id: CaseId) =>
  analyse(id, {
    store,
    files,
    judge: async (facts, runId) =>
      judge(await findModel(), { runId, budget: new Budget(config.runBudgetUsd) }, facts),
    changed: feed.changed,
    log,
  });

const queue = new RunQueue({
  store,
  atOnce: config.doubles.atOnce,
  changed: feed.changed,
  log,
  run: async (id, cancelled) => {
    await runCase(id, cancelled, {
      store,
      files,
      doubles,
      decideFor: (runId) => {
        const context = { runId, budget: new Budget(config.runBudgetUsd) };
        return async (look, signal) => decideWith(await findModel(), context)(look, signal);
      },
      emailDomain: config.personaEmailDomain,
      limits: config.runLimits,
      changed: feed.changed,
      log,
    });
    if (store.getCase(id).status === "analysing") await conclude(id);
  },
  ...(onSprite
    ? {
        onActive: createKeepAwake((error) => {
          log.warn(`Could not change how long this Sprite stays awake: ${String(error)}`);
        }),
      }
    : {}),
});

recoverInterrupted(store, log);
const sweep = () =>
  sweepStrays({ store, doubles, isActive: queue.isActive, log }).catch((error: unknown) => {
    log.warn(`Could not look for left-over Doubles: ${String(error)}`);
  });

const webDir = join(import.meta.dirname, "../../web/dist");
const app = createApp({
  api: createApi({ store, files, queue, feed }),
  release: config.release,
  ...(existsSync(webDir) ? { webDir } : {}),
});
const server = serve({ fetch: app.fetch, hostname: config.host, port: config.port }, () => {
  log.info(`Version ${config.release} is listening on port ${config.port}.`);
});
await Promise.all([findModel(), sweep()]);
queue.start();
// Visits that were over but not yet judged when Home stopped. Everything needed is on disk.
for (const { id } of store.casesByStatus("analysing"))
  conclude(id).catch((error: unknown) => {
    log.error(`${id} could not be judged: ${String(error)}`);
  });
setInterval(() => void sweep(), 10 * 60_000).unref();

/** A visit that is cut off here is made again after the restart, so there is nothing to wait for. */
function shutdown(): void {
  server.close();
  db.close();
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
