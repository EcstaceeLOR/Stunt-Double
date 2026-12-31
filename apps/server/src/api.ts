import { Readable } from "node:stream";
import {
  type Case,
  CaseId,
  type Evidence,
  EvidenceId,
  isFinal,
  MyVisits,
  NewCase,
  NewShare,
  type PastVisit,
  Proof,
  Takedown,
} from "@stunt-double/shared";
import { type Context, Hono } from "hono";
import { practiceSite } from "@stunt-double/shared/practice";
import { z } from "zod";
import { languageOf, sayIn } from "./words/languages.ts";
import { bodyLimit } from "hono/body-limit";
import { streamSSE } from "hono/streaming";
import { checkLink, findLinks } from "./links/check-link.ts";
import { type Gate, targetOf } from "./limits/gate.ts";
import { type Account } from "./accounts/accounts.ts";
import { accountApi, type AccountApiOptions, accountOf } from "./accounts/pages.ts";
import { circleApi } from "./circles/api.ts";
import { CircleError, type Circles } from "./circles/circles.ts";
import { knownVisitor, type Visitor, visitorOf } from "./limits/visitor.ts";
import type { Log } from "./log.ts";
import { type FollowUps, NoMailboxError } from "./mail/follow-ups.ts";
import type { Mailroom } from "./mail/mailroom.ts";
import { likelyCountry } from "./personas/country.ts";
import { makePersona } from "./personas/persona.ts";
import type { Notices } from "./notices/notices.ts";
import { isPushService } from "./notices/push.ts";
import { onlyThePicture } from "./pictures/read-picture.ts";
import { forget } from "./privacy/forget.ts";
import { zip, type ZipEntry } from "./privacy/zip.ts";
import type { CaseFeed } from "./runs/case-feed.ts";
import { type FindContacts, findContacts } from "./takedown/contacts.ts";
import { writeReport } from "./takedown/report.ts";
import type { Proofs } from "./proof/proofs.ts";
import { viewOf } from "./runs/case-view.ts";
import type { RunQueue } from "./runs/run-queue.ts";
import { mainRun } from "./signals/main-run.ts";
import { sendMedia } from "./sharing/media.ts";
import { sharedVisit } from "./sharing/redact.ts";
import type { ShareStore } from "./sharing/share-store.ts";
import type { EvidenceFiles } from "./store/evidence-files.ts";
import { type CaseStore, IllegalMoveError, NotFoundError } from "./store/case-store.ts";
import type { Voices } from "./voice/voices.ts";

export interface ApiOptions {
  store: CaseStore;
  files: EvidenceFiles;
  queue: RunQueue;
  feed: CaseFeed;
  gate: Gate;
  keepDays: number;
  shares: ShareStore;
  log: Log;
  voices: Voices;
  /** Tells people that their visit is over. Left out where nothing can be sent. */
  notices?: Notices;
  /** Looks up who can take a site down. */
  contactsOf?: FindContacts;
  /** Lets people sign in. Left out where nobody has set that up. */
  signingIn?: Omit<AccountApiOptions, "forgetAll">;
  /** People who show each other their visits. That takes accounts. */
  circles?: Circles;
  /** Takes in emails that people forward. */
  mailroom?: Mailroom;
  /** Collects what scammers write to the people they think they caught. */
  followUps?: FollowUps;
  /** Makes evidence files that people can pass on. */
  proofs?: Proofs;
  /** Copies the message out of a screenshot. Left out where there is no model to do it. */
  readPicture?: (picture: Uint8Array) => Promise<string>;
  /** The services that this site could use and doesn’t, by their names on the privacy page. */
  leftOut?: () => Promise<string[]>;
}

/** Only the makers of browsers, so nobody can have us call something of their own. */
const AskForNotice = z.strictObject({
  endpoint: z.url().max(1000).refine(isPushService),
});

const DAY_MS = 24 * 60 * 60_000;
/** Often enough that no proxy on the way thinks the connection has died. */
const HEARTBEAT_MS = 15_000;
/** The evidence a browser may ask for. */
const SHOWN = new Set(["screenshot", "video", "voice"]);

export function createApi(options: ApiOptions): Hono {
  const { store, files, queue, feed, gate, keepDays, shares, log, notices, readPicture, voices } =
    options;
  const { contactsOf = findContacts(), signingIn, circles, mailroom, followUps, proofs } = options;
  /** A deleted visit may have had a mailbox. */
  const drop = async (id: CaseId): Promise<boolean> => {
    const gone = await forget({ store, files }, id);
    if (gone) void followUps?.check();
    return gone;
  };
  const api = new Hono();

  const account = (c: Context): Account | null =>
    signingIn ? accountOf(signingIn.accounts, c) : null;
  /** Whose cases these are: the account’s, or else the browser’s. */
  const owner = (c: Context): string | null => account(c)?.id ?? knownVisitor(c);
  const visitorIn = (c: Context): Visitor => {
    const [signedIn, browser] = [account(c), visitorOf(c)];
    return signedIn
      ? { ...browser, id: signedIn.id }
      : { ...browser, guest: signingIn !== undefined };
  };

  const view = viewOf(options);
  /** A visit belongs to the browser or account that started it. To any other, it does not exist. */
  const idIn = (c: Context, wanted = c.req.param("id")): CaseId => {
    const id = CaseId.safeParse(wanted);
    if (!id.success || !store.isBy(id.data, owner(c))) throw new NotFoundError("No such case");
    return id.data;
  };

  api.use(async (c, next) => {
    c.header("cache-control", "no-store");
    // Another website must not be able to start or stop anything from a visitor's browser.
    const from = c.req.header("sec-fetch-site");
    if (c.req.method !== "GET" && from && from !== "same-origin")
      return c.json({ error: "forbidden" }, 403);
    await next();
  });
  const atMost = (kilobytes: number) =>
    bodyLimit({
      maxSize: kilobytes * 1024,
      onError: (c) => c.json({ error: "too_large", message: "That’s too big for us." }, 413),
    });
  const [words, pictures] = [atMost(64), atMost(3072)];
  api.use((c, next) => (c.req.path.endsWith("/pictures/read") ? pictures : words)(c, next));

  /** Nothing about the picture is kept, only sent on to be read. */
  api.post("/pictures/read", async (c) => {
    const picture = onlyThePicture(new Uint8Array(await c.req.arrayBuffer()));
    if (!picture) return c.json({ error: "not_a_picture" }, 415);
    const cannot = (message: string) => c.json({ error: "unreadable", message }, 503);
    if (!readPicture) return cannot("We can’t read pictures right now. Paste the link instead.");
    const no = gate.refusePicture(visitorIn(c));
    if (no) return c.json({ error: no.error, message: no.message }, no.status);
    try {
      const text = await readPicture(picture);
      return text
        ? c.json({ text })
        : c.json({ error: "no_text", message: "We found no message in that picture." }, 422);
    } catch (error) {
      log.warn(`A picture could not be read: ${String(error)}`);
      return cannot("We can’t read pictures right now. Paste the link instead.");
    }
  });

  api.post("/cases", async (c) => {
    const input = NewCase.safeParse(await c.req.json().catch(() => null));
    if (!input.success) return c.json({ error: "invalid_request" }, 400);
    const { text, link: chosen } = input.data;
    const links = findLinks(text);
    const [first] = links;
    if (!first)
      return c.json({ error: "no_link", message: "There’s no link in that. Copy all of it." }, 422);
    if (chosen !== undefined && !links.includes(chosen))
      return c.json({ error: "invalid_request" }, 400);
    if (chosen === undefined && links.length > 1) return c.json({ choose: links });
    const url = chosen ?? first;
    const message = text.trim() === url ? null : text;
    const link = checkLink(url);
    if (link.decision === "refuse")
      return c.json({ error: link.reason, message: link.message }, 422);
    const visitor = visitorIn(c);
    const no = gate.refuse(visitor, link);
    if (no) return c.json({ error: no.error, message: no.message, case: no.case }, no.status);
    const { id } = store.createCase({
      url,
      message,
      visitor,
      target: targetOf(link),
      language: languageOf(c),
    });
    store.moveCase(id, "checking");
    store.moveCase(id, link.decision === "ask" ? "awaiting_confirmation" : "queued");
    queue.start();
    return c.json(view(id), 201);
  });

  api.get("/cases/:id", (c) => c.json(view(idIn(c))));

  const mine = (c: Context) => {
    const visitor = owner(c);
    return visitor ? store.casesOf(visitor) : [];
  };

  api.delete("/cases/:id", async (c) =>
    (await drop(idIn(c)))
      ? c.body(null, 204)
      : c.json({ error: "still_going", message: "Call the visit off first." }, 409),
  );
  api.get("/cases/:id/download", (c) => sendAway(c, [store.getCase(idIn(c))], options));

  api.get("/visits", (c) =>
    c.json(MyVisits.parse({ keepDays, visits: mine(c).map((found) => summary(found, options)) })),
  );
  api.get("/visits/download", (c) => sendAway(c, mine(c), options));
  api.delete("/visits", async (c) => {
    for (const { id } of mine(c)) await drop(id);
    return c.body(null, 204);
  });

  api.route(
    "/account",
    signingIn
      ? accountApi({
          ...signingIn,
          forgetAll: async ({ id }) => {
            if (store.unfinishedFor(id)) return false;
            for (const found of store.casesOf(id)) await drop(found.id);
            circles?.leaveAll(id);
            return true;
          },
        })
      : new Hono().get("/", (c) => c.json({ signIn: false, email: null })),
  );

  api.get("/left-out", async (c) => c.json({ services: (await options.leftOut?.()) ?? [] }));
  api.get("/mail", (c) => c.json({ address: mailroom?.address ?? null }));
  /** Only a knock on the door. Whoever it is, we go and look for ourselves. */
  api.post("/mail", (c) => {
    void mailroom?.check();
    void followUps?.check();
    return c.body(null, 204);
  });

  api.get("/notices/key", (c) =>
    notices ? c.text(notices.publicKey) : c.json({ error: "not_found" }, 404),
  );
  api.post("/cases/:id/notice", async (c) => {
    const id = idIn(c);
    const input = AskForNotice.safeParse(await c.req.json().catch(() => null));
    if (!notices || !input.success) return c.json({ error: "invalid_request" }, 400);
    if (isFinal(store.getCase(id).status)) return c.json({ error: "too_late" }, 409);
    notices.ask(id, input.data.endpoint);
    return c.body(null, 204);
  });
  /** Asked by a browser that was just woken up. */
  api.post("/notices", (c) => {
    const signedIn = account(c);
    const news = notices?.newest(mine(c).map(({ id }) => id));
    const found = news ?? (signedIn && circles?.news(signedIn.id));
    if (!found) return c.json(null);
    const say = sayIn(languageOf(c));
    return c.json({ ...found, title: say(found.title), body: say(found.body) });
  });

  const mediaIn = (c: Context, caseId: CaseId): Evidence => {
    const id = EvidenceId.safeParse(c.req.param("media"));
    if (!id.success) throw new NotFoundError("No such evidence");
    const item = store.getEvidence(id.data);
    if (!SHOWN.has(item.kind) || store.getRun(item.runId).caseId !== caseId)
      throw new NotFoundError("No such evidence");
    return item;
  };

  /** Only words. It is the person who sends it, from their own email. */
  api.get("/cases/:id/report", async (c) => {
    const report = writeReport(view(idIn(c)));
    if (!report) return c.json({ error: "no_report" }, 409);
    const contacts = report.practice ? [] : await contactsOf(new URL(report.page).hostname);
    return c.json(Takedown.parse({ ...report, contacts }));
  });

  /** A file for a bank or the police. It is only made when the person asks for it. */
  api.get("/cases/:id/proof", (c) => {
    const id = idIn(c);
    const can = Boolean(proofs?.ready) && writeReport(view(id)) !== null;
    return c.json(Proof.parse({ can, id: proofs?.of(id) ?? null }));
  });
  api.post("/cases/:id/proof", async (c) => {
    const found = view(idIn(c));
    if (!writeReport(found)) return c.json({ error: "no_report" }, 409);
    const id = (await proofs?.make(found)) ?? null;
    return id ? c.json(Proof.parse({ can: true, id }), 201) : c.json({ error: "not_now" }, 503);
  });
  api.delete("/cases/:id/proof", (c) => {
    proofs?.takeBack(idIn(c));
    return c.body(null, 204);
  });
  /** For whoever has the link. Fetched and unlocked every time, so nothing is left behind here. */
  api.get("/proof/:proof/:part{pdf|film}", async (c) => {
    const part = c.req.param("part") === "film" ? "film" : "pdf";
    const file = await proofs?.open(c.req.param("proof"), part).catch((error: unknown) => {
      log.warn(`An evidence file could not be opened: ${String(error)}`);
      return "away" as const;
    });
    if (file === "away") return c.text("We can’t get this file right now. Try again later.", 503);
    if (!file) return c.text("This file is gone. Whoever sent you the link took it back.", 404);
    const [type, how] =
      part === "pdf"
        ? ["application/pdf", 'inline; filename="evidence.pdf"']
        : ["video/webm", 'attachment; filename="film.webm"'];
    return c.body(new Uint8Array(file), 200, { "content-type": type, "content-disposition": how });
  });

  /** Exactly what others would see, so its owner can look before there is a link. */
  api.get("/cases/:id/shared", (c) => c.json(sharedVisit(view(idIn(c)))));
  api.post("/cases/:id/share", async (c) => {
    const id = idIn(c);
    const input = NewShare.safeParse(await c.req.json().catch(() => null));
    if (!input.success) return c.json({ error: "invalid_request" }, 400);
    if (!store.verdict(id)) return c.json({ error: "no_verdict" }, 409);
    // The visit itself may be deleted before that, and then the link has nothing left to show.
    const until = Math.min(
      Date.now() + input.data.days * DAY_MS,
      store.getCase(id).updatedAt + keepDays * DAY_MS,
    );
    return c.json(shares.make(id, until), 201);
  });
  api.delete("/cases/:id/share", (c) => {
    shares.stop(idIn(c));
    return c.body(null, 204);
  });

  const sharedIn = (c: Context): CaseId => {
    const id = shares.caseOf(c.req.param("share") ?? "");
    if (!id) throw new NotFoundError("No such link");
    return id;
  };
  api.get("/shared/:share", (c) => c.json(sharedVisit(view(sharedIn(c)))));
  /** Asked for again every time, so that nothing is left once a link is switched off. */
  api.get("/shared/:share/media/:media", (c) =>
    sendMedia(c, files, mediaIn(c, sharedIn(c)), "no-store"),
  );

  if (circles)
    api.route(
      "/circles",
      circleApi({
        circles,
        store,
        account,
        own: idIn,
        shared: (id) => sharedVisit(view(id)),
        media: (c, id) => sendMedia(c, files, mediaIn(c, id), "no-store"),
        voice: (id) => voices.of(id),
      }),
    );

  /** Made the first time someone asks. An empty list means that there is no voice to be had. */
  api.get("/cases/:id/voice", async (c) => c.json(await voices.of(idIn(c))));
  api.get("/shared/:share/voice", async (c) => c.json(await voices.of(sharedIn(c))));

  api.get("/cases/:id/media/:media", async (c) => {
    const item = mediaIn(c, idIn(c));
    // It is named after its content, so it can never change.
    return sendMedia(c, files, item, "private, max-age=86400, immutable");
  });

  /** The person agrees that opening the link could do something by itself. */
  api.post("/cases/:id/confirm", (c) => {
    const id = idIn(c);
    if (store.getCase(id).status === "awaiting_confirmation") store.moveCase(id, "queued");
    queue.start();
    return c.json(view(id));
  });

  api.post("/cases/:id/cancel", (c) => {
    const id = idIn(c);
    queue.cancel(id);
    return c.json(view(id));
  });

  /**
   * Sends a new Double to a scam that was found out, this time with an address that works. What
   * the scammer writes to it shows up with the new visit.
   */
  api.post("/cases/:id/watch", async (c) => {
    const { url, message } = store.getCase(idIn(c));
    const { verdict, runs, link } = view(idIn(c));
    const wanted = runs.some(({ steps }) =>
      steps.some(({ requested }) => requested.includes("email")),
    );
    const bad = verdict?.outcome === "scam" || verdict?.outcome === "very_suspicious";
    if (!followUps || !wanted || !bad || link.decision === "refuse" || practiceSite(url))
      return c.json({ error: "nothing_to_watch" }, 409);
    const visitor = visitorIn(c);
    const no = gate.refuse(visitor, link);
    if (no) return c.json({ error: no.error, message: no.message, case: no.case }, no.status);
    const { id } = store.createCase({
      url,
      message,
      visitor,
      target: targetOf(link),
      language: languageOf(c),
    });
    store.moveCase(id, "checking");
    const country = likelyCountry(link, message);
    const { username } = makePersona({ country, emailDomain: "example.com" });
    try {
      await followUps.start(id, username);
    } catch (error) {
      store.deleteCase(id);
      if (!(error instanceof NoMailboxError)) log.warn(`No mailbox was made: ${String(error)}`);
      const why = "We couldn’t make a mailbox. Try again in a minute.";
      const said = error instanceof NoMailboxError ? error.message : why;
      return c.json({ error: "no_mailbox", message: said }, 503);
    }
    store.moveCase(id, "queued");
    queue.start();
    return c.json(view(id), 201);
  });
  api.delete("/cases/:id/watch", async (c) => {
    await followUps?.stop(idIn(c));
    return c.body(null, 204);
  });

  api.get("/cases/:id/live", (c) => {
    const id = idIn(c);
    view(id);
    return streamSSE(c, async (stream) => {
      let news = true;
      let wake: () => void = () => undefined;
      const stop = feed.watch(id, () => {
        news = true;
        wake();
      });
      stream.onAbort(() => {
        stop();
        wake();
      });
      while (!stream.aborted) {
        if (news) {
          news = false;
          const now = view(id);
          await stream.writeSSE({ data: JSON.stringify(now) });
          if (isFinal(now.status)) break;
          continue;
        }
        const timedOut = await new Promise<boolean>((resolve) => {
          const timer = setTimeout(resolve, HEARTBEAT_MS, true);
          wake = () => {
            clearTimeout(timer);
            resolve(false);
          };
        });
        if (timedOut) await stream.write(": still here\n\n");
      }
      stop();
    });
  });

  api.notFound((c) => c.json({ error: "not_found" }, 404));
  api.onError((error, c) => {
    if (error instanceof NotFoundError) return c.json({ error: "not_found" }, 404);
    if (error instanceof IllegalMoveError) return c.json({ error: "too_late" }, 409);
    if (error instanceof CircleError)
      return c.json({ error: "not_possible", message: error.message }, 409);
    throw error;
  });
  return api;
}

function summary(found: Case, { store, followUps }: ApiOptions): PastVisit {
  const { id, status, createdAt, url } = found;
  const link = checkLink(url);
  const verdict = store.verdict(id);
  const run = mainRun(store, store.runs(id));
  const pictures = run ? store.evidence(run.id).filter(({ kind }) => kind === "screenshot") : [];
  const turn = run && store.steps(run.id).find((step) => step.id === verdict?.turningPoint);
  return {
    id,
    status,
    createdAt,
    host: link.decision === "refuse" ? "An address we couldn’t open" : link.host,
    outcome: verdict?.outcome ?? null,
    emails: followUps?.of(id)?.emails.length ?? 0,
    headline: verdict?.headline ?? null,
    picture: (pictures.find(({ at }) => at === turn?.at) ?? pictures.at(-1))?.id ?? null,
  };
}

const ENDING: Record<string, string> = {
  "image/jpeg": "jpg",
  "video/webm": "webm",
  "audio/mpeg": "mp3",
  "application/json": "json",
};

/** Everything there is about these cases, as a zip file. */
function sendAway(c: Context, cases: Case[], options: ApiOptions): Response {
  const { store, files, log, followUps } = options;
  async function* entries(): AsyncGenerator<ZipEntry> {
    for (const [index, found] of cases.entries()) {
      const day = new Date(found.createdAt).toISOString().slice(0, 10);
      const folder = `${day}-visit-${cases.length - index}`;
      let count = 0;
      const runs = store.runs(found.id).map((run) => ({
        ...run,
        steps: store.steps(run.id),
        files: store.evidence(run.id).map(({ kind, at, mediaType, sha256 }) => {
          const number = String((count += 1)).padStart(3, "0");
          return { name: `${number}-${kind}.${ENDING[mediaType] ?? "bin"}`, kind, at, sha256 };
        }),
      }));
      const about = {
        ...found,
        runs,
        signals: store.signals(found.id),
        verdict: store.verdict(found.id),
        watching: followUps?.of(found.id) ?? null,
      };
      yield { name: `${folder}/visit.json`, content: Buffer.from(JSON.stringify(about, null, 2)) };
      for (const { name, sha256 } of runs.flatMap((run) => run.files)) {
        const content = await files.get(sha256).catch((error: unknown) => {
          log.warn(`A file is missing from a download: ${String(error)}`);
          return null;
        });
        if (content) yield { name: `${folder}/${name}`, content };
      }
    }
  }
  return c.body(Readable.toWeb(Readable.from(zip(entries()))) as ReadableStream, 200, {
    "content-type": "application/zip",
    "content-disposition": 'attachment; filename="stunt-double-visits.zip"',
  });
}
