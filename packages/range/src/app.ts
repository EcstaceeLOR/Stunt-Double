import { randomBytes } from "node:crypto";
import { type Context, Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { isValidPass } from "./pass.ts";
import { renderPage } from "./render.ts";
import { RANGE_SITES } from "./sites.ts";

export interface RangeOptions {
  /** Signs the passes that let a Double see the pages as a target would. */
  passSecret: string;
}

const COOKIE = "range_pass";

/**
 * Serves the practice sites, each under its own folder. A request body is never read, so nothing
 * typed into a form can be stored or passed on, whatever else goes wrong.
 */
export function createRange({ passSecret }: RangeOptions): Hono {
  const app = new Hono();

  const show = (c: Context) => {
    const site = RANGE_SITES.find((known) => known.id === c.req.param("site"));
    if (!site) return c.notFound();

    const offered = c.req.query("pass");
    if (isValidPass(passSecret, offered)) {
      setCookie(c, COOKIE, offered ?? "", { httpOnly: true, sameSite: "Lax", maxAge: 900 });
    }
    const live = isValidPass(passSecret, offered ?? getCookie(c, COOKIE));

    const name = c.req.param("page") ?? "";
    if (name === "SupportConnect.exe" && site.id === "tech-support") {
      c.header("content-disposition", 'attachment; filename="SupportConnect.exe"');
      return c.body("This is a harmless text file from the Stunt Double training range.\n");
    }
    const page = Object.hasOwn(site.pages, name) ? site.pages[name] : undefined;
    if (!page) return c.notFound();
    if (page.redirect) return c.redirect(page.redirect, 302);

    const chosen = (site.shownTo ?? /\bMobile\b/).test(c.req.header("user-agent") ?? "");
    const shown = site.decoy && live && !chosen ? site.decoy : page;
    const nonce = randomBytes(16).toString("base64");
    c.header(
      "content-security-policy",
      `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`,
    );
    c.header("x-robots-tag", "noindex, nofollow");
    c.header("cache-control", "no-store");
    c.header("referrer-policy", "no-referrer");
    return c.html(renderPage({ site, page: shown, live, nonce }));
  };

  // Addresses inside each site are relative, so its first page has to end with a slash.
  app.get("/:site", (c) => c.redirect(`${c.req.param("site")}/${new URL(c.req.url).search}`, 302));
  app.get("/:site/", show);
  app.get("/:site/:page", show);
  app.post("/:site/:page", (c) => {
    const site = RANGE_SITES.find((known) => known.id === c.req.param("site"));
    if (!site || !Object.hasOwn(site.pages, c.req.param("page"))) return c.notFound();
    // Straight to the next page. Whatever was sent is left unread.
    return c.redirect(c.req.param("page"), 303);
  });
  app.notFound((c) => c.text("Nothing here.", 404));
  return app;
}
