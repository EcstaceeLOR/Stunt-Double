import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";

export interface AppOptions {
  /** Everything under /api. */
  api?: Hono;
  /** Which version is running. The setup script waits for it to answer. */
  release?: string;
  /** The built web app. Left out in development, where Vite serves it. */
  webDir?: string;
}

export function createApp({ api, release = "dev", webDir }: AppOptions = {}): Hono {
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

  app.get("/healthz", (c) => c.json({ ok: true, release }));
  if (api) app.route("/api", api);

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
