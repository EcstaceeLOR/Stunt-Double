import { open } from "node:fs/promises";
import { Readable } from "node:stream";
import { CaseId, CaseView, EvidenceId, isFinal, NewCase, RunView } from "@stunt-double/shared";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { streamSSE } from "hono/streaming";
import { checkLink, findLinks } from "./links/check-link.ts";
import type { CaseFeed } from "./runs/case-feed.ts";
import type { RunQueue } from "./runs/run-queue.ts";
import type { EvidenceFiles } from "./store/evidence-files.ts";
import { type CaseStore, IllegalMoveError, NotFoundError } from "./store/case-store.ts";

export interface ApiOptions {
  store: CaseStore;
  files: EvidenceFiles;
  queue: RunQueue;
  feed: CaseFeed;
}

/** Often enough that no proxy on the way thinks the connection has died. */
const HEARTBEAT_MS = 15_000;
/** The evidence a browser may ask for. The page's own words are only ever shown as part of a case. */
const SHOWN = new Set(["screenshot", "video"]);

export function createApi({ store, files, queue, feed }: ApiOptions): Hono {
  const api = new Hono();

  const view = (id: CaseId): CaseView => {
    const found = store.getCase(id);
    return CaseView.parse({
      ...found,
      link: checkLink(found.url),
      ahead: queue.ahead(id),
      runs: store.runs(id).map((run) =>
        RunView.parse({
          ...run,
          stages: store.stages(run.id),
          steps: store.steps(run.id),
          media: store.evidence(run.id).filter(({ kind }) => SHOWN.has(kind)),
        }),
      ),
      signals: store.signals(id),
      verdict: store.verdict(id),
    });
  };
  const idIn = (c: Context): CaseId => {
    const id = CaseId.safeParse(c.req.param("id"));
    if (!id.success) throw new NotFoundError("No such case");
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
  api.use(bodyLimit({ maxSize: 64 * 1024, onError: (c) => c.json({ error: "too_large" }, 413) }));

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
    const { id } = store.createCase({ url, message });
    store.moveCase(id, "checking");
    store.moveCase(id, link.decision === "ask" ? "awaiting_confirmation" : "queued");
    queue.start();
    return c.json(view(id), 201);
  });

  api.get("/cases/:id", (c) => c.json(view(idIn(c))));

  /** Pictures and videos. Phones only play a video that can be asked for in parts. */
  api.get("/cases/:id/media/:media", async (c) => {
    const caseId = idIn(c);
    const id = EvidenceId.safeParse(c.req.param("media"));
    if (!id.success) throw new NotFoundError("No such evidence");
    const item = store.getEvidence(id.data);
    if (!SHOWN.has(item.kind) || store.getRun(item.runId).caseId !== caseId)
      throw new NotFoundError("No such evidence");

    const part = readRange(c.req.header("range"), item.bytes);
    if (part === "outside") return c.body(null, 416, { "content-range": `bytes */${item.bytes}` });
    const { start, end } = part ?? { start: 0, end: item.bytes - 1 };
    const file = await open(files.path(item.sha256));
    return c.body(
      Readable.toWeb(file.createReadStream({ start, end })) as ReadableStream,
      part ? 206 : 200,
      {
        "content-type": item.mediaType,
        "content-length": String(end - start + 1),
        "accept-ranges": "bytes",
        // It is named after its content, so it can never change.
        "cache-control": "private, max-age=86400, immutable",
        ...(part ? { "content-range": `bytes ${start}-${end}/${item.bytes}` } : {}),
      },
    );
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
    throw error;
  });
  return api;
}

/** Reads a header such as `bytes=0-1023`. Asking for several parts at once gets the whole file. */
function readRange(
  header: string | undefined,
  size: number,
): { start: number; end: number } | "outside" | null {
  const [, from = "", to = ""] = /^bytes=(\d*)-(\d*)$/.exec(header ?? "") ?? [];
  if (!from && !to) return null;
  const start = from ? Number(from) : Math.max(0, size - Number(to));
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
  return start > end ? "outside" : { start, end };
}
