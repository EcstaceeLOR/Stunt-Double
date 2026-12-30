import { CaseId, CaseView, isFinal, NewCase, RunView } from "@stunt-double/shared";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { streamSSE } from "hono/streaming";
import { checkLink } from "./links/check-link.ts";
import type { CaseFeed } from "./runs/case-feed.ts";
import type { RunQueue } from "./runs/run-queue.ts";
import { type CaseStore, IllegalMoveError, NotFoundError } from "./store/case-store.ts";

export interface ApiOptions {
  store: CaseStore;
  queue: RunQueue;
  feed: CaseFeed;
}

/** Often enough that no proxy on the way thinks the connection has died. */
const HEARTBEAT_MS = 15_000;

export function createApi({ store, queue, feed }: ApiOptions): Hono {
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
        }),
      ),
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
    const { url, message = null } = input.data;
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
