import { createHash, randomBytes } from "node:crypto";
import { type Context, Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import { forgetBrowser, knownVisitor } from "../limits/visitor.ts";
import type { Log } from "../log.ts";
import { type Account, type Accounts, SESSION_DAYS } from "./accounts.ts";
import type { SignIn } from "./workos.ts";

const SESSION = "session";
const ATTEMPT = "signing-in";
/** How long somebody may take, with an email to wait for. */
const ATTEMPT_SECONDS = 60 * 60;
/** Starts the state of a second try, so that there is never a third. */
const AGAIN = "again.";

const cookie = (c: Context, maxAge: number) => ({
  httpOnly: true,
  sameSite: "Lax" as const,
  path: "/",
  maxAge,
  secure: c.req.header("x-forwarded-proto") === "https",
});

/** What the browser remembers between leaving for the sign-in page and coming back. */
const Attempt = z.object({
  state: z.string().min(20),
  verifier: z.string().min(43),
  /** Only ever a page of ours. */
  to: z.string().regex(/^\/(?!\/)[\w/-]*$/),
});

const random = () => randomBytes(32).toString("base64url");
const pack = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
const unpack = (text: string | undefined): unknown => {
  try {
    return JSON.parse(Buffer.from(text ?? "", "base64url").toString("utf8"));
  } catch {
    return null;
  }
};

export interface SignInPagesOptions {
  accounts: Accounts;
  signIn: SignIn;
  log: Log;
  /** Who else somebody was to us before they had an account. */
  before?: (email: string) => string[];
}

/** The two addresses a browser passes through to sign in. */
export function signInPages(options: SignInPagesOptions): Hono {
  const { accounts, signIn, log, before = () => [] } = options;
  const pages = new Hono();

  const setOut = (c: Context, to: string, mark = ""): Response => {
    const [state, verifier] = [mark + random(), random()];
    setCookie(c, ATTEMPT, pack({ state, verifier, to }), cookie(c, ATTEMPT_SECONDS));
    c.header("cache-control", "no-store");
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    return c.redirect(signIn.start({ state, challenge }));
  };

  pages.get("/sign-in", (c) =>
    setOut(c, Attempt.shape.to.catch("/visits").parse(c.req.query("to"))),
  );

  pages.get("/signed-in", async (c) => {
    c.header("cache-control", "no-store");
    const attempt = Attempt.safeParse(unpack(getCookie(c, ATTEMPT)));
    deleteCookie(c, ATTEMPT, { path: "/" });
    const { code, state = "", error = "" } = c.req.query();
    // Without this, somebody could send a link that signs people in to an account of the sender.
    if (!code || !attempt.success || state !== attempt.data.state) {
      const known = attempt.success ? attempt.data : null;
      const why = !code
        ? `no code came back (${/^[a-z_]{1,40}$/.test(error) ? error : "no reason given"})`
        : known
          ? "it was not the attempt this browser started last"
          : "this browser knew of no attempt";
      log.warn(`Somebody could not sign in: ${why}`);
      const second = state.startsWith(AGAIN) || known?.state.startsWith(AGAIN);
      // They took too long, or have two of these pages open. The other side knows them by now, so
      // an attempt of our own mostly comes straight back.
      if (code && !second) return setOut(c, known?.to ?? "/visits", AGAIN);
      return c.redirect("/visits?sign-in=failed");
    }
    try {
      const person = await signIn.finish(code, attempt.data.verifier);
      const browser = knownVisitor(c);
      const session = accounts.enter(person, [
        ...before(person.email),
        ...(browser ? [browser] : []),
      ]);
      setCookie(c, SESSION, session, cookie(c, SESSION_DAYS * 24 * 60 * 60));
      // Its visits are in the account now. After signing out, this browser is a new one.
      forgetBrowser(c);
      return c.redirect(attempt.data.to);
    } catch (error) {
      log.warn(`Somebody could not sign in: ${String(error)}`);
      return c.redirect("/visits?sign-in=failed");
    }
  });
  return pages;
}

export interface AccountApiOptions {
  accounts: Accounts;
  signIn: SignIn;
  /** Deletes everything an account has. Says no while a visit is still going on. */
  forgetAll: (account: Account) => Promise<boolean>;
}

export const accountOf = (accounts: Accounts, c: Context): Account | null =>
  accounts.of(getCookie(c, SESSION));

/** Only signs out and deletes. Signing in needs a page of its own. */
export function accountApi({ accounts, signIn, forgetAll }: AccountApiOptions): Hono {
  const api = new Hono();
  const leave = (c: Context): { next: string | null } => {
    const session = accounts.leave(getCookie(c, SESSION) ?? "");
    deleteCookie(c, SESSION, { path: "/" });
    return { next: session && signIn.leave(session) };
  };
  api.get("/", (c) => c.json({ signIn: true, email: accountOf(accounts, c)?.email ?? null }));
  api.post("/leave", (c) => c.json(leave(c)));
  api.delete("/", async (c) => {
    const account = accountOf(accounts, c);
    if (!account) return c.json({ error: "not_signed_in" }, 401);
    if (!(await forgetAll(account)))
      return c.json({ error: "still_going", message: "Call the visit off first." }, 409);
    const left = leave(c);
    accounts.delete(account.id);
    return c.json(left);
  });
  return api;
}
