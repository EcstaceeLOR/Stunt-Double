import { rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { type CaseId, isFinal } from "@stunt-double/shared";
import { KEEP_DAYS } from "@stunt-double/shared/outside";
import { practiceSite } from "@stunt-double/shared/practice";
import type { Hono } from "hono";
import { Accounts } from "./accounts/accounts.ts";
import { signInPages } from "./accounts/pages.ts";
import type { SignIn } from "./accounts/workos.ts";
import { Circles } from "./circles/circles.ts";
import { dropReplaced } from "./backup/archive.ts";
import { lastBackup } from "./backup/last.ts";
import { type ApiOptions, createApi } from "./api.ts";
import { createApp } from "./app.ts";
import type { Doubles } from "./doubles/doubles.ts";
import { Gate, type Limits } from "./limits/gate.ts";
import { FollowUps } from "./mail/follow-ups.ts";
import { Mailroom, type MailroomOptions } from "./mail/mailroom.ts";
import { Notices } from "./notices/notices.ts";
import { publicPushKey, pushKey, pushWith, type SendPush } from "./notices/push.ts";
import { forgetOld } from "./privacy/forget.ts";
import { Proofs, type ProofsOptions } from "./proof/proofs.ts";
import { CaseFeed } from "./runs/case-feed.ts";
import { runCase, type RunCaseOptions } from "./runs/run-case.ts";
import { RunQueue, type RunQueueOptions } from "./runs/run-queue.ts";
import { recoverInterrupted, sweepStrays } from "./runs/strays.ts";
import { Fingerprints, type FingerprintsOptions } from "./seen-before/fingerprints.ts";
import { ShareStore } from "./sharing/share-store.ts";
import { CaseStore } from "./store/case-store.ts";
import { DATABASE, openDatabase } from "./store/database.ts";
import { EvidenceFiles } from "./store/evidence-files.ts";
import { ModelCallStore } from "./store/model-calls.ts";
import { analyse, type AnalyseOptions } from "./verdict/analyse.ts";
import { Voices, type VoicesOptions } from "./voice/voices.ts";
import { createOwnerApi, ownerKey } from "./watch/owner.ts";
import { Watch, type WatchOptions } from "./watch/watch.ts";

export interface Parts
  extends
    Pick<RunCaseOptions, "decideFor" | "emailDomain" | "log">,
    Pick<RunQueueOptions, "atOnce" | "onActive">,
    Pick<AnalyseOptions, "judge" | "lookUp">,
    Pick<VoicesOptions, "speak">,
    Pick<FingerprintsOptions, "findIndex">,
    Pick<WatchOptions, "passesEndAt" | "tell">,
    Pick<ApiOptions, "readPicture" | "leftOut">,
    Partial<Pick<MailroomOptions, "findPost">>,
    Partial<Pick<ProofsOptions, "findBox">> {
  dataDir: string;
  /** The most the model may cost in a day, in US dollars. */
  dailyBudgetUsd: number;
  limits?: Partial<Limits>;
  /** Visits are deleted after this many days. */
  keepDays?: number;
  doubles: Doubles;
  release?: string;
  /** The address people know the site by. Push services want to know who is calling. */
  site?: string;
  /** Who checks that people are who they say. Without it, nobody can sign in, and nobody has to. */
  signIn?: SignIn | undefined;
  /** Tests put something else in the place of the push services. */
  push?: SendPush;
  webDir?: string;
  /** How far one visit may go. */
  runLimits: RunCaseOptions["limits"];
}

export interface StuntDouble {
  app: Hono;
  modelCalls: ModelCallStore;
  gate: Gate;
  /** Picks up whatever was going on before a restart, then starts taking visits. */
  start: () => Promise<void>;
  close: () => void;
}

const DAY_MS = 24 * 60 * 60_000;
const SWEEP_MS = 10 * 60_000;

/** Put into the data folder by an update, so that visits end before the server does. */
export const HOLD_FILE = "changing-over";
/** An update that was broken off doesn’t hold anything up for longer than this. */
const HOLD_MS = 10 * 60_000;

/** Puts the whole server together. What it can’t make itself, such as Doubles, is passed in. */
export function assemble(parts: Parts): StuntDouble {
  const { dataDir, doubles, log, keepDays = KEEP_DAYS } = parts;
  const db = openDatabase(join(dataDir, DATABASE));
  const store = new CaseStore(db);
  const files = new EvidenceFiles(join(dataDir, "evidence"));
  const feed = new CaseFeed();
  const vapid = pushKey(join(dataDir, "push-key.pem"));
  const { site = "https://localhost", push = pushWith(vapid, site) } = parts;
  const notices = new Notices({ db, store, push, publicKey: publicPushKey(vapid), log });
  const circles = parts.signIn && new Circles({ db, push, log });
  const { findPost, findBox, readPicture } = parts;
  const proofs = findBox && new Proofs({ db, store, files, log, site, findBox });
  const followUps =
    findPost && new FollowUps({ db, store, log, findPost, changed: (id) => feed.changed(id) });
  const mailboxFor = (id: CaseId): string | null => followUps?.addressFor(id) ?? null;
  const changed = (id: CaseId): void => {
    feed.changed(id);
    const found = store.getCase(id);
    if (!isFinal(found.status)) return;
    void notices.tell(id);
    mailroom?.caseOver(id);
    followUps?.visitOver(id);
    if (store.verdict(id)?.outcome === "scam" && !practiceSite(found.url)) circles?.scamFound(id);
  };

  const shares = new ShareStore(db);
  const voices = new Voices({ ...parts, store, files });
  const modelCalls = new ModelCallStore(db);
  const pauseFile = join(dataDir, "paused");
  const gate = new Gate({
    store,
    ...(parts.limits ? { limits: parts.limits } : {}),
    spentToday: () => modelCalls.since(Date.now() - DAY_MS).costUsd,
    dailyBudgetUsd: parts.dailyBudgetUsd,
    pauseFile,
  });

  const holdFile = join(dataDir, HOLD_FILE);
  const hold = (): boolean => {
    const since = statSync(holdFile, { throwIfNoEntry: false })?.mtimeMs;
    return since !== undefined && since > Date.now() - HOLD_MS;
  };

  const prints = new Fingerprints({ ...parts, db });
  const conclude = (id: CaseId) => analyse(id, { ...parts, store, files, prints, changed });
  const queue = new RunQueue({
    ...parts,
    store,
    changed,
    hold,
    run: async (id, cancelled) => {
      const shut = gate.shut(store.getCase(id).url);
      if (shut) {
        store.moveCase(id, "failed", shut.message);
        changed(id);
        return;
      }
      await runCase(id, cancelled, {
        ...parts,
        limits: parts.runLimits,
        store,
        files,
        changed,
        mailboxFor,
      });
      if (store.getCase(id).status === "analysing") await conclude(id);
      watch.caseOver(id);
    },
  });
  const { release = "dev", atOnce, dailyBudgetUsd } = parts;
  const watch = new Watch({
    ...parts,
    ...{ store, modelCalls, queue, atOnce, dailyBudgetUsd, pauseFile, release },
    lastBackup: () => lastBackup(dataDir),
  });
  recoverInterrupted(store, log);
  const sweep = () =>
    sweepStrays({ store, doubles, isActive: queue.isActive, log })
      .then((left) => watch.swept(left))
      .catch((error: unknown) => {
        log.warn(`Could not look for left-over Doubles: ${String(error)}`);
      });
  const tidy = () =>
    Promise.all([forgetOld({ store, files, keepDays, log }), dropReplaced(dataDir)])
      .catch((error: unknown) => {
        log.warn(`Could not delete old visits: ${String(error)}`);
      })
      .then(() => Promise.all([prints.sync(), proofs?.look()]));
  let sweeping: NodeJS.Timeout | undefined;

  const accounts = new Accounts(db);
  const signingIn = parts.signIn && { accounts, signIn: parts.signIn };
  const secret = ownerKey(join(dataDir, "mail-key"));
  const mailroom: Mailroom | undefined =
    findPost &&
    new Mailroom({
      ...{ db, store, files, gate, queue, shares, log, keepDays, site, secret, findPost },
      ...(readPicture ? { readPicture } : {}),
      ...(signingIn ? { accountOf: (email) => accounts.withEmail(email) } : {}),
    });
  const api = createApi({
    ...parts,
    ...(signingIn && circles ? { signingIn, circles } : {}),
    store,
    files,
    queue,
    feed,
    gate,
    keepDays,
    shares,
    voices,
    notices,
    ...(mailroom ? { mailroom } : {}),
    ...(followUps ? { followUps } : {}),
    ...(proofs ? { proofs } : {}),
  });
  api.route("/owner", createOwnerApi({ key: ownerKey(join(dataDir, "owner-key")), watch }));

  /** What somebody did by email before they had an account becomes part of it. */
  const before = (email: string) => (mailroom ? [mailroom.visitorId(email)] : []);

  return {
    app: createApp({
      ...parts,
      api,
      active: () => queue.active,
      ...(signingIn ? { signInPages: signInPages({ ...signingIn, log, before }) } : {}),
    }),
    modelCalls,
    gate,
    async start() {
      rmSync(holdFile, { force: true });
      await sweep();
      queue.start();
      sweeping = setInterval(() => {
        queue.start();
        void sweep();
        void tidy();
        void mailroom?.check();
        void followUps?.check();
      }, SWEEP_MS).unref();
      void tidy();
      void mailroom?.check();
      void followUps?.check();
      // Visits that were over but not yet judged. Everything needed for that is on disk.
      for (const { id } of store.casesByStatus("analysing"))
        conclude(id).catch((error: unknown) => {
          log.error(`${id} could not be judged: ${String(error)}`);
        });
    },
    close() {
      clearInterval(sweeping);
      db.close();
    },
  };
}
