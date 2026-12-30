import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
  type KeyObject,
} from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

/** Browsers get their notifications through whoever made them. We send nothing to anyone else. */
const PUSH_SERVICES = [
  "fcm.googleapis.com",
  "push.services.mozilla.com",
  "push.apple.com",
  "notify.windows.com",
];

export function isPushService(endpoint: string): boolean {
  const url = URL.parse(endpoint);
  return (
    url?.protocol === "https:" &&
    url.port === "" &&
    PUSH_SERVICES.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`))
  );
}

/** The key that shows a push service that it is always the same site calling. */
export function pushKey(file: string): KeyObject {
  if (!existsSync(file)) {
    const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    writeFileSync(file, privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
  }
  return createPrivateKey(readFileSync(file));
}

/** The half that browsers get, in the form they want it. */
export function publicPushKey(key: KeyObject): string {
  const { x = "", y = "" } = createPublicKey(key).export({ format: "jwk" });
  const [left, right] = [Buffer.from(x, "base64url"), Buffer.from(y, "base64url")];
  return Buffer.concat([Buffer.of(4), left, right]).toString("base64url");
}

const HALF_A_DAY = 12 * 60 * 60;
const encoded = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** Says who is calling, as RFC 8292 describes. */
export function introduce(endpoint: string, key: KeyObject, site: string, now: number): string {
  const body = [
    encoded({ typ: "JWT", alg: "ES256" }),
    encoded({
      aud: new URL(endpoint).origin,
      exp: Math.floor(now / 1000) + HALF_A_DAY,
      sub: site,
    }),
  ].join(".");
  const signed = sign("sha256", Buffer.from(body), { key, dsaEncoding: "ieee-p1363" });
  return `vapid t=${body}.${signed.toString("base64url")}, k=${publicPushKey(key)}`;
}

export type SendPush = (endpoint: string) => Promise<"sent" | "gone">;

/**
 * Wakes the browser with an empty message. It then asks us what there is to say, so the push
 * service learns that something happened and never what.
 */
export const pushWith =
  (key: KeyObject, site: string, send: typeof fetch = fetch): SendPush =>
  async (endpoint) => {
    const reply = await send(endpoint, {
      method: "POST",
      headers: {
        authorization: introduce(endpoint, key, site, Date.now()),
        ttl: "3600",
        urgency: "high",
      },
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (reply.status === 404 || reply.status === 410) return "gone";
    if (!reply.ok) throw new Error(`The push service answered ${reply.status}`);
    return "sent";
  };
