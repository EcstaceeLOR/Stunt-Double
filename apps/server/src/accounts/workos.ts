import { z } from "zod";

/** Somebody who has just proved who they are. */
export interface Proven {
  /** What the other side knows them by. It never changes, unlike an email address. */
  id: string;
  email: string;
  /** Their session over there, so that signing out here can end it too. */
  session: string | null;
}

export interface SignIn {
  /** Where the browser goes to sign in. */
  start: (attempt: { state: string; challenge: string }) => string;
  /** Turns the code that the browser came back with into a person. */
  finish: (code: string, verifier: string) => Promise<Proven>;
  /** Where the browser goes to sign out there as well. */
  leave: (session: string) => string;
}

const Reply = z.object({
  user: z.object({ id: z.string().min(1), email: z.email(), email_verified: z.boolean() }),
  access_token: z.string().optional(),
});

/**
 * WorkOS AuthKit: an emailed code, a passkey or Google, on their page. Each attempt carries its own
 * proof (PKCE), so there is no secret that Home would have to keep.
 */
export function signInWithWorkOs(options: {
  clientId: string;
  /** The address people know this site by. */
  site: string;
  address?: string;
  send?: typeof fetch;
}): SignIn {
  const { clientId, site, address = "https://api.workos.com", send = fetch } = options;
  const at = (path: string, query: Record<string, string>) =>
    `${address}/user_management/${path}?${new URLSearchParams(query).toString()}`;
  return {
    start: ({ state, challenge }) =>
      at("authorize", {
        response_type: "code",
        provider: "authkit",
        client_id: clientId,
        redirect_uri: `${site}/signed-in`,
        state,
        code_challenge: challenge,
        code_challenge_method: "S256",
      }),
    async finish(code, verifier) {
      const reply = await send(`${address}/user_management/authenticate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          grant_type: "authorization_code",
          client_id: clientId,
          code,
          code_verifier: verifier,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!reply.ok) throw new Error(`WorkOS answered ${reply.status}`);
      const { user, access_token: token } = Reply.parse(await reply.json());
      if (!user.email_verified) throw new Error("WorkOS has not checked this email address");
      return { id: user.id, email: user.email, session: token ? sessionIn(token) : null };
    },
    leave: (session) => at("sessions/logout", { session_id: session }),
  };
}

/** The middle part of the token names the session. It came straight from WorkOS, so it is genuine. */
function sessionIn(token: string): string | null {
  try {
    const claims: unknown = JSON.parse(
      Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8"),
    );
    return z.object({ sid: z.string().min(1) }).parse(claims).sid;
  } catch {
    return null;
  }
}
