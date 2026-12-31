import { existsSync } from "node:fs";
import { join } from "node:path";
import { serve } from "@hono/node-server";
import { OUTSIDE_SERVICES } from "@stunt-double/shared/outside";
import { decideWith } from "./agent/decision.ts";
import { simpleVisitor, withBackUp } from "./agent/habits.ts";
import type { Decide } from "./agent/visit.ts";
import { assemble } from "./assemble.ts";
import { signInWithWorkOs } from "./accounts/workos.ts";
import { restoreIfAsked } from "./backup/archive.ts";
import { loadConfig } from "./config.ts";
import { findConnection, notConnected } from "./connectors.ts";
import { FlyDoubles } from "./doubles/fly-doubles.ts";
import { createLog } from "./log.ts";
import { openAgentMail } from "./mail/agentmail.ts";
import type { PostOffice } from "./mail/agentmail.ts";
import { Budget } from "./model/budget.ts";
import { ModelClient } from "./model/model-client.ts";
import { readPicture } from "./pictures/read-picture.ts";
import { type Box, openBox } from "./proof/box.ts";
import { createKeepAwake } from "./runs/keep-awake.ts";
import { openPinecone, type ScamIndex } from "./seen-before/pinecone.ts";
import { judge } from "./verdict/judge.ts";
import { type Speak, speakWith } from "./voice/deepgram.ts";
import { tellAt } from "./watch/tell.ts";

if (existsSync(".env")) process.loadEnvFile(".env");
const config = loadConfig(process.env);
const log = createLog(config.logLevel);
// Fly sets this on a Sprite. Anywhere else there are no connectors to look for.
const onSprite = Boolean(process.env["SPRITE_NAME"]);

let connected: ModelClient | undefined;
/** Looks again on every visit until Claude is there, so connecting it does not need a restart. */
async function findModel(): Promise<ModelClient> {
  if (connected) return connected;
  const found = onSprite ? await findConnection("Claude") : null;
  if (found && "missing" in found) log.warn(found.missing);
  const model = new ModelClient({
    model: config.modelName,
    smallModel: config.smallModelName,
    onCall: (call) => {
      stuntDouble.modelCalls.add(call);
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

let voice: Speak | undefined;
/** The same for the voice of the films, which is optional. */
async function findVoice(): Promise<Speak> {
  if (voice) return voice;
  const found = await findConnection("Deepgram");
  if ("missing" in found) throw new Error(found.missing);
  voice = speakWith(found.address);
  return voice;
}

/** Only makes it quicker to see that a scam is an old one, so nobody waits for it. */
async function findIndex(): Promise<ScamIndex | null> {
  const found = await findConnection("Pinecone");
  return "address" in found ? openPinecone(found.address) : null;
}

/** Keeps evidence files for people who want one. Without it, nobody is offered any. */
async function findBox(): Promise<Box | null> {
  const found = await findConnection("Box");
  return "address" in found ? openBox(found.address) : null;
}

/** Lets people forward emails to us. Without it there is only the site. */
async function findPost(): Promise<PostOffice | null> {
  const found = await findConnection("AgentMail");
  return "address" in found
    ? openAgentMail(found.address, { site: config.publicUrl.origin })
    : null;
}

const CONNECTORS = OUTSIDE_SERVICES.filter(
  ({ name, optional }) => optional && name !== "WorkOS",
).map(({ name }) => name);
const ASK_AGAIN_MS = 5 * 60_000;
let told: { at: number; names: Promise<string[]> } | undefined;
/** For the privacy page. Whatever is connected later shows up there by itself. */
function leftOut(): Promise<string[]> {
  if (!told || told.at < Date.now() - ASK_AGAIN_MS)
    told = {
      at: Date.now(),
      names: (onSprite ? notConnected(CONNECTORS) : Promise.resolve(CONNECTORS)).then((names) =>
        config.workosClientId ? names : [...names, "WorkOS"],
      ),
    };
  return told.names;
}

try {
  const restored = await restoreIfAsked(config.dataDir);
  if (restored) log.info(`A backup with ${restored.visits} visits took the place of the data.`);
} catch (error) {
  log.error(`The backup was refused, so nothing changed: ${String(error)}`);
}

const doubles = new FlyDoubles({ accessFile: config.doubles.accessFile });
const webDir = join(import.meta.dirname, "../../web/dist");
const stuntDouble = assemble({
  dataDir: config.dataDir,
  doubles,
  passesEndAt: doubles.passesEndAt,
  ...(config.alertWebhook ? { tell: tellAt(config.alertWebhook) } : {}),
  atOnce: config.doubles.atOnce,
  emailDomain: config.personaEmailDomain,
  runLimits: config.runLimits,
  dailyBudgetUsd: config.dailyBudgetUsd,
  keepDays: config.keepDays,
  release: config.release,
  site: config.publicUrl.origin,
  ...(config.workosClientId
    ? {
        signIn: signInWithWorkOs({
          clientId: config.workosClientId,
          site: config.publicUrl.origin,
        }),
      }
    : {}),
  log,
  leftOut,
  decideFor: (runId, { practice, language }) => {
    const context = { runId, budget: new Budget(config.runBudgetUsd) };
    const ask: Decide = async (look, signal) =>
      decideWith(await findModel(), context, language)(look, signal);
    if (!practice) return ask;
    if (!stuntDouble.gate.mayUseModel({ practice })) return simpleVisitor();
    return withBackUp(ask, simpleVisitor(), (why) => {
      log.warn(`${runId} goes on without Claude, because it is only practice: ${String(why)}`);
    });
  },
  judge: async (facts, runId) =>
    judge(await findModel(), { runId, budget: new Budget(config.runBudgetUsd) }, facts),
  readPicture: async (picture) =>
    readPicture(await findModel(), { runId: null, budget: new Budget(0.1) }, picture),
  ...(existsSync(webDir) ? { webDir } : {}),
  ...(onSprite
    ? {
        speak: async (line) => (await findVoice())(line),
        findIndex,
        findPost,
        findBox,
        onActive: createKeepAwake((error) => {
          log.warn(`Could not change how long this Sprite stays awake: ${String(error)}`);
        }),
      }
    : {}),
});

const { app } = stuntDouble;
const server = serve({ fetch: app.fetch, hostname: config.host, port: config.port }, () => {
  log.info(`Version ${config.release} is listening on port ${config.port}.`);
});
await Promise.all([findModel(), stuntDouble.start()]);

/** A visit that is cut off here is made again after the restart, so there is nothing to wait for. */
function shutdown(): void {
  server.close();
  stuntDouble.close();
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
