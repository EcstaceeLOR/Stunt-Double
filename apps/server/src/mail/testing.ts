import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CaseId } from "@stunt-double/shared";
import { vi } from "vitest";
import { assemble, type StuntDouble } from "../assemble.ts";
import { CaseStore } from "../store/case-store.ts";
import { DATABASE, openDatabase } from "../store/database.ts";
import { openAgentMail } from "./agentmail.ts";
import { PretendAgentMail } from "./pretend-agentmail.ts";

const quiet = () => undefined;
const never = () => Promise.reject(new Error("Nobody asks"));
const SITE = "https://stunt.example.net";

export interface PostedSite {
  app: StuntDouble["app"];
  db: ReturnType<typeof openDatabase>;
  store: CaseStore;
  post: PretendAgentMail;
  /** The address that people forward to. */
  us: string;
  /** Every picture that was given to somebody to read. */
  read: Uint8Array[];
  close: () => void;
}

/** Until something that happens by itself has happened. */
export const settled = (check: () => void) => vi.waitFor(check, { timeout: 5000, interval: 20 });

/**
 * The whole server with a pretend mail service. No Double can be made here, so visits wait in line
 * until a test ends them.
 */
export async function openPostedSite(): Promise<PostedSite> {
  const dir = mkdtempSync(join(tmpdir(), "stunt-double-mail-"));
  const post = new PretendAgentMail();
  const read: Uint8Array[] = [];
  const site = assemble({
    dataDir: dir,
    site: SITE,
    doubles: {
      template: () => new Promise(quiet),
      copy: never,
      wake: never,
      list: () => Promise.resolve([]),
      destroy: () => Promise.resolve(),
    },
    atOnce: 0,
    emailDomain: "example.com",
    dailyBudgetUsd: 1,
    runLimits: { steps: 5, seconds: 10 },
    log: { debug: quiet, info: quiet, warn: quiet, error: quiet },
    push: () => Promise.resolve("sent"),
    decideFor: () => never,
    judge: never,
    lookUp: () => Promise.resolve([]),
    signIn: { start: () => "", finish: never, leave: () => "" },
    readPicture: (picture) => {
      read.push(picture);
      return Promise.resolve("Royal Mail: pay at https://bad-post.top/fee");
    },
    findPost: () =>
      Promise.resolve(openAgentMail("https://mail.internal/", { site: SITE, send: post.send })),
  });
  await site.start();
  await vi.waitUntil(() => post.inboxes.size === 1, { timeout: 5000, interval: 20 });
  const db = openDatabase(join(dir, DATABASE));
  return {
    app: site.app,
    db,
    store: new CaseStore(db),
    post,
    us: [...post.inboxes.keys()][0] ?? "",
    read,
    close() {
      db.close();
      site.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

/** Ends a visit as if its Double had come back from a scam. */
export function comesBack(store: CaseStore, id: CaseId): void {
  store.moveCase(id, "running");
  store.moveCase(id, "analysing");
  const summary = "It asked for a card at bad-post.top.";
  const seen = { kind: "wants_card", state: "warning", source: "the film", stepId: null } as const;
  const signal = store.addSignal({ ...seen, caseId: id, summary });
  store.saveVerdict({
    caseId: id,
    outcome: "scam",
    headline: "It wanted your card.",
    claims: [{ text: summary, evidence: [signal.id] }],
    turningPoint: null,
  });
  store.moveCase(id, "ready");
}
