import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { serveStatic } from "@hono/node-server/serve-static";
import { SharedVisit } from "@stunt-double/shared";
import { type Context, Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { HOME_PREVIEW, type Preview, previewOf, withPreview } from "./sharing/preview.ts";

export interface AppOptions {
  /** Everything under /api. */
  api?: Hono;
  /** The addresses people pass through to sign in. */
  signInPages?: Hono;
  /** Which version is running. The setup script waits for it to answer. */
  release?: string;
  /** How many visits are going on. An update waits until there are none. */
  active?: () => number;
  /** The built web app. Left out in development, where Vite serves it. */
  webDir?: string;
}

export function createApp(options: AppOptions = {}): Hono {
  const { api, signInPages, release = "dev", active, webDir } = options;
  const app = new Hono();
  app.use(
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", "data:", "blob:"],
        // Vite puts very small fonts inside the stylesheet.
        fontSrc: ["'self'", "data:"],
        objectSrc: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
      xFrameOptions: "DENY",
    }),
  );

  app.get("/healthz", (c) => c.json({ ok: true, release, active: active?.() ?? 0 }));
  if (api) app.route("/api", api);
  if (signInPages) app.route("/", signInPages);

  if (webDir) {
    const page = async (c: Context, preview: Preview): Promise<Response> => {
      const html = await readFile(join(webDir, "index.html"), "utf8");
      const { protocol, host } = new URL(c.req.url);
      const origin = `${c.req.header("x-forwarded-proto") ?? protocol.slice(0, -1)}://${host}`;
      c.header("cache-control", "no-cache");
      return c.html(withPreview(html, preview, origin));
    };
    const hidden = (c: Context) => {
      c.header("x-robots-tag", "noindex, nofollow, noarchive");
    };
    // Pages with an address of their own, so that people can come back to them.
    app.on("GET", ["/", "/privacy", "/settings", "/phone"], (c) => page(c, HOME_PREVIEW));
    const parts = ["", "/share", "/report", "/circle"].map((part) => `/case/:id${part}`);
    const own = [...parts, "/visits", "/owner", "/circles", "/circle/:visit", "/join/:code"];
    app.on("GET", own, (c) => {
      hidden(c);
      return page(c, HOME_PREVIEW);
    });
    app.get("/s/:share", async (c) => {
      hidden(c);
      const found = await api?.request(`/shared/${encodeURIComponent(c.req.param("share"))}`);
      return page(c, found?.ok ? previewOf(SharedVisit.parse(await found.json())) : HOME_PREVIEW);
    });
  }
  /** The short way to an evidence file, for people to send. */
  const proof = async (c: Context, id: string, part: string): Promise<Response> => {
    const found = await api?.request(`/proof/${encodeURIComponent(id)}/${part}`);
    if (!found) return c.notFound();
    const reply = new Response(found.body, found);
    reply.headers.set("x-robots-tag", "noindex, nofollow, noarchive");
    return reply;
  };
  app.get("/proof/:id", (c) => proof(c, c.req.param("id"), "pdf"));
  app.get("/proof/:id/film", (c) => proof(c, c.req.param("id"), "film"));
  // The page's own worker takes this in on the phone. This is only for when it isn't there yet.
  app.post("/share", (c) => c.redirect("/", 303));
  if (webDir)
    app.get(
      "*",
      serveStatic({
        root: webDir,
        onFound: (path, c) => {
          // Built files carry a fingerprint in their name, so they never change.
          const forever = /[\\/]assets[\\/]/.test(path);
          c.header("cache-control", forever ? "public, max-age=31536000, immutable" : "no-cache");
        },
      }),
    );

  app.notFound((c) => c.json({ error: "not_found" }, 404));
  return app;
}
