import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MyVisits } from "@stunt-double/shared";
import { afterEach, beforeEach, expect, test } from "vitest";
import { z } from "zod";
import { assemble, type StuntDouble } from "../assemble.ts";
import { openDatabase } from "../store/database.ts";
import { Accounts, SESSION_DAYS } from "./accounts.ts";
import { type SignIn, signInWithWorkOs } from "./workos.ts";

const SITE = "https://stunt-double.example";
const quiet = () => undefined;

/** A browser: it keeps its cookies, and follows nothing by itself. */
class Browser {
  readonly cookies = new Map<string, string>();
  readonly #site: StuntDouble;
  constructor(site: StuntDouble) {
    this.#site = site;
  }
  async go(path: string, init: RequestInit = {}): Promise<Response> {
    const cookie = [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
    const reply = await this.#site.app.request(path, {
      ...init,
      headers: { cookie, "content-type": "application/json", "x-forwarded-proto": "https" },
    });
    for (const line of reply.headers.getSetCookie()) {
      const [, name = "", value = ""] = /^([^=]+)=([^;]*)/.exec(line) ?? [];
      if (value && !/max-age=0/i.test(line)) this.cookies.set(name, value);
      else this.cookies.delete(name);
      if (value) expect(line).toMatch(/HttpOnly; Secure; SameSite=Lax/);
    }
    return reply;
  }
  /** Goes through the sign-in page as this person. */
  async signIn(who: string, to?: string): Promise<Response> {
    const away = await this.go(`/sign-in${to ? `?to=${encodeURIComponent(to)}` : ""}`);
    const state = new URL(away.headers.get("location") ?? "").searchParams.get("state") ?? "";
    return this.go(`/signed-in?code=${who}&state=${state}`);
  }
  async send(site = "parcel-fee"): Promise<string> {
    const body = JSON.stringify({ text: `Pay now: https://${site}.example.com/` });
    const reply = await this.go("/api/cases", { method: "POST", body });
    return z.object({ id: z.string() }).parse(await reply.json()).id;
  }
  async visits(): Promise<string[]> {
    const { visits } = MyVisits.parse(await (await this.go("/api/visits")).json());
    return visits.map(({ id }) => id);
  }
  sees = async (id: string): Promise<number> => (await this.go(`/api/cases/${id}`)).status;
  callOff = (id: string): Promise<Response> =>
    this.go(`/api/cases/${id}/cancel`, { method: "POST" });
}

const whereTo = (reply: Response): string => reply.headers.get("location") ?? "";

/** Knows everyone by the code they come back with. */
const signIn: SignIn = {
  start: ({ state, challenge }) => `https://sign-in.example/?state=${state}&c=${challenge}`,
  finish: (code) =>
    code === "nobody"
      ? Promise.reject(new Error("No such code"))
      : Promise.resolve({ id: `user_${code}`, email: `${code}@example.com`, session: `s_${code}` }),
  leave: (session) => `https://sign-in.example/out?${session}`,
};

let dir: string;
let site: StuntDouble;
const open = (parts: { signIn?: SignIn } = { signIn }): StuntDouble =>
  assemble({
    dataDir: dir,
    doubles: {
      template: () => Promise.resolve("v1"),
      copy: () => Promise.resolve(),
      // Never ready, so every visit goes on until it is called off.
      wake: (_name, signal) =>
        new Promise((_ready, giveUp) => {
          signal.addEventListener("abort", () => giveUp(new Error("Called off")));
        }),
      list: () => Promise.resolve([]),
      destroy: () => Promise.resolve(),
    },
    atOnce: 1,
    emailDomain: "example.com",
    dailyBudgetUsd: 1,
    limits: { perHour: 100, perDay: 5, perDayAsGuest: 2 },
    runLimits: { steps: 5, seconds: 10 },
    log: { debug: quiet, info: quiet, warn: quiet, error: quiet },
    decideFor: () => () => Promise.reject(new Error("Nobody asks")),
    judge: () => Promise.reject(new Error("Nobody asks")),
    lookUp: () => Promise.resolve([]),
    ...parts,
  });
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "stunt-double-accounts-"));
  site = open();
});
afterEach(() => {
  site.close();
  rmSync(dir, { recursive: true, force: true });
});

test("what a browser did before signing in moves into the account, and is there on every device", async () => {
  const [laptop, phone] = [new Browser(site), new Browser(site)];
  const first = await laptop.send();
  await laptop.callOff(first);
  const back = await laptop.signIn("ada", "/case/" + first);
  expect(back.headers.get("location")).toBe("/case/" + first);
  expect(await laptop.visits()).toEqual([first]);

  await phone.signIn("ada");
  expect(await phone.visits()).toEqual([first]);
  expect(await (await phone.go("/api/account")).json()).toEqual({
    signIn: true,
    email: "ada@example.com",
  });
});

test("nobody opens a visit of another account, or of a browser that isn’t signed in", async () => {
  const [ada, ben, guest] = [new Browser(site), new Browser(site), new Browser(site)];
  await ada.signIn("ada");
  await ben.signIn("ben");
  const [hers, his, theirs] = [await ada.send(), await ben.send("prize-draw"), await guest.send()];
  for (const [who, own] of [
    [ada, hers],
    [ben, his],
    [guest, theirs],
  ] as const) {
    expect(await who.visits()).toEqual([own]);
    for (const id of [hers, his, theirs]) {
      expect(await who.sees(id)).toBe(id === own ? 200 : 404);
      if (id === own) continue;
      for (const path of ["download", "report", "shared", "voice", "live"])
        expect((await who.go(`/api/cases/${id}/${path}`)).status).toBe(404);
      expect((await who.callOff(id)).status).toBe(404);
      expect((await who.go(`/api/cases/${id}`, { method: "DELETE" })).status).toBe(404);
    }
  }
});

test("signing out ends the session on the server, also for a copy of the cookie", async () => {
  const [ada, thief] = [new Browser(site), new Browser(site)];
  await ada.signIn("ada");
  const id = await ada.send();
  for (const [name, value] of ada.cookies) thief.cookies.set(name, value);
  expect(await thief.sees(id)).toBe(200);

  const out = await ada.go("/api/account/leave", { method: "POST" });
  expect(await out.json()).toEqual({ next: "https://sign-in.example/out?s_ada" });
  expect(await thief.sees(id)).toBe(404);
  expect(await ada.sees(id)).toBe(404);
  // The browser it was made on can’t get back in through its old cookie either.
  expect(await ada.visits()).toEqual([]);
});

test("a sign-in that this browser didn’t start, or that went wrong, signs nobody in", async () => {
  const ada = new Browser(site);
  for (const path of ["/signed-in", "/signed-in?error=access_denied&state=made-up"])
    expect(whereTo(await ada.go(path))).toBe("/visits?sign-in=failed");
  // A code from somebody else is thrown away, and this browser is asked who it is.
  for (const before of ["/visits", "/sign-in"]) {
    await ada.go(before);
    const reply = whereTo(await ada.go("/signed-in?code=ben&state=made-up"));
    expect(reply).toMatch(/^https:\/\/sign-in\.example\/\?state=again\./);
  }
  expect(whereTo(await ada.signIn("nobody"))).toContain("failed");
  expect(ada.cookies.has("session")).toBe(false);
  // Only pages of ours are gone to afterwards.
  for (const to of ["https://evil.example", "//evil.example", "/\\evil.example"])
    expect((await new Browser(site).signIn("ada", to)).headers.get("location")).toBe("/visits");
});

test("somebody who took too long, or has two sign-in pages open, still gets in", async () => {
  const stateIn = (reply: Response) => new URL(whereTo(reply)).searchParams.get("state") ?? "";
  for (const forgets of [true, false]) {
    const ada = new Browser(site);
    const first = stateIn(await ada.go("/sign-in?to=/circles"));
    if (forgets) ada.cookies.delete("signing-in");
    else await ada.go("/sign-in?to=/circles");
    const second = stateIn(await ada.go(`/signed-in?code=ada&state=${first}`));
    expect(second).not.toBe(first);
    const reply = await ada.go(`/signed-in?code=ada&state=${second}`);
    expect(whereTo(reply)).toBe(forgets ? "/visits" : "/circles");
    expect(await (await ada.go("/api/account")).json()).toMatchObject({ email: "ada@example.com" });
  }
  // A browser that keeps no cookies is not sent back and forth for ever.
  const forgetful = new Browser(site);
  const state = stateIn(await forgetful.go("/signed-in?code=ada&state=made-up"));
  forgetful.cookies.clear();
  expect(whereTo(await forgetful.go(`/signed-in?code=ada&state=${state}`))).toContain("failed");
});

test("a guest gets a few visits a day, and more after signing in", async () => {
  const ada = new Browser(site);
  await ada.callOff(await ada.send());
  await ada.callOff(await ada.send());
  const text = "https://parcel-fee.example.com/";
  const send = () => ada.go("/api/cases", { method: "POST", body: JSON.stringify({ text }) });
  const no = await send();
  expect(no.status).toBe(429);
  expect(await no.json()).toMatchObject({ error: "sign_in" });
  await ada.signIn("ada");
  expect((await send()).status).toBe(201);
});

test("deleting an account deletes its visits and signs it out everywhere", async () => {
  const [laptop, phone] = [new Browser(site), new Browser(site)];
  await laptop.signIn("ada");
  await phone.signIn("ada");
  const id = await laptop.send();
  expect((await laptop.go("/api/account", { method: "DELETE" })).status).toBe(409);
  await laptop.callOff(id);
  expect((await laptop.go("/api/account", { method: "DELETE" })).status).toBe(200);
  expect(await (await phone.go("/api/account")).json()).toMatchObject({ email: null });
  await phone.signIn("ada");
  expect(await phone.visits()).toEqual([]);
});

test("where nobody set it up, there is no way to sign in and nothing asks for it", async () => {
  site.close();
  site = open({});
  const guest = new Browser(site);
  expect(await (await guest.go("/api/account")).json()).toEqual({ signIn: false, email: null });
  expect((await guest.go("/sign-in")).status).toBe(404);
  for (let n = 0; n < 3; n++) await guest.callOff(await guest.send());
  expect(await guest.visits()).toHaveLength(3);
});

test("a session ends by itself, and its cookie is only stored as a code", () => {
  let now = 1_000_000;
  const db = openDatabase(":memory:");
  const accounts = new Accounts(db, () => now);
  const cookie = accounts.enter({ id: "user_1", email: "ada@example.com", session: null }, []);
  expect(accounts.of(cookie)?.email).toBe("ada@example.com");
  expect(JSON.stringify(db.prepare("SELECT * FROM sessions").all())).not.toContain(cookie);
  now += SESSION_DAYS * 24 * 60 * 60_000;
  expect(accounts.of(cookie)).toBeNull();
});

test("WorkOS is asked with a proof instead of a secret", async () => {
  const token = `x.${Buffer.from('{"sid":"session_1"}').toString("base64url")}.x`;
  let asked: unknown;
  let checked = true;
  const workos = signInWithWorkOs({
    clientId: "client_1",
    site: SITE,
    send: (_url, init) => {
      asked = JSON.parse(typeof init?.body === "string" ? init.body : "null");
      const user = { id: "user_1", email: "ada@example.com", email_verified: checked };
      return Promise.resolve(Response.json({ user, access_token: token }));
    },
  });
  const verifier = "v".repeat(43);
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const url = new URL(workos.start({ state: "abc", challenge }));
  expect(url.origin + url.pathname).toBe("https://api.workos.com/user_management/authorize");
  expect(Object.fromEntries(url.searchParams)).toEqual({
    response_type: "code",
    provider: "authkit",
    client_id: "client_1",
    redirect_uri: `${SITE}/signed-in`,
    state: "abc",
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  expect(await workos.finish("code_1", verifier)).toEqual({
    id: "user_1",
    email: "ada@example.com",
    session: "session_1",
  });
  expect(asked).toEqual({
    grant_type: "authorization_code",
    client_id: "client_1",
    code: "code_1",
    code_verifier: verifier,
  });
  checked = false;
  await expect(workos.finish("code_1", verifier)).rejects.toThrow("not checked");
});
