import type { LinkConcern } from "@stunt-double/shared";

export interface Concern {
  kind: LinkConcern;
  message: string;
}

const MESSAGES: Record<LinkConcern, string> = {
  password_reset: "This looks like a password reset link. Opening it could use it up.",
  sign_in: "This looks like a private sign-in link. Whoever opens it may be let into an account.",
  confirmation: "Opening this may confirm an account or an email address.",
  invitation: "This looks like a personal invitation. Opening it may accept it.",
  unsubscribe: "Opening this tells the sender that the address it was sent to is in use.",
  approval: "Opening this may approve something, such as a payment or a sign-in.",
  secret_token:
    "This link carries a private code that may be meant only for the person it was sent to.",
};

// These act on whoever they were sent to, so they are asked about even without a visible code.
const ALWAYS: [LinkConcern, RegExp][] = [
  [
    "password_reset",
    /\b(reset|forgot|forgotten|change|set|new|update|recover)( your| my| account)? (password|pass|pwd|passwd|passcode|pin)\b|\b(password|pwd|passwd) (reset|recovery|change|forgot|update)\b|\bpw ?reset\b|\baccount recovery\b|\bresetpassword\b|\bpasswordreset\b|\bforgotpassword\b/,
  ],
  ["unsubscribe", /\b(unsubscribe|unsub|opt ?out|email preferences)\b/],
  ["approval", /\boauth2? authorize\b|\bdevice (login|activate|code)\b/],
];

// Common words that matter only when the link also carries a code that identifies someone.
const WITH_CODE: [LinkConcern, RegExp][] = [
  ["password_reset", /\b(reset|recover|recovery|password)\b/],
  ["sign_in", /\b(magic|passwordless|one time|login|log in|signin|sign in|sso|auth|session)\b/],
  ["invitation", /\b(invite|invitation|invites|join|rsvp)\b/],
  ["approval", /\b(approve|approval|authorise|authorize|consent|accept|allow)\b/],
  ["confirmation", /\b(confirm|confirmation|verify|verification|activate|activation|validate)\b/],
];

const CODE_NAMES =
  /^(token|jwt|otp|ticket|secret|sig|signature|access_?token|id_?token|auth|session|sid|nonce|magic|key|code|t|hash|x-amz-signature)$/i;

/** What opening this link might do, judged only from its address. */
export function concernsIn(url: URL): Concern[] {
  const words = [url.hostname.split(".").slice(0, -2).join(" "), url.pathname, url.search, url.hash]
    .join(" ")
    .replace(/%[0-9a-f]{2}/gi, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ");
  const named = [...url.searchParams, ...new URLSearchParams(url.hash.slice(1))];
  const values = [...url.pathname.split("/"), ...named.map(([, value]) => value)];
  const hasCode =
    values.some(looksRandom) ||
    named.some(([name, value]) => CODE_NAMES.test(name) && value.length >= 6);

  const kinds = new Set<LinkConcern>();
  for (const [kind, pattern] of ALWAYS) if (pattern.test(words)) kinds.add(kind);
  if (hasCode && kinds.size === 0) {
    const kind = WITH_CODE.find(([, pattern]) => pattern.test(words))?.[0];
    if (kind) kinds.add(kind);
    else if (named.some(([name, value]) => CODE_NAMES.test(name) && looksRandom(value)))
      kinds.add("secret_token");
  }
  return [...kinds].map((kind) => ({ kind, message: MESSAGES[kind] }));
}

/** Long text no person would choose: a signed token, a UUID, or a jumble of letters and digits. */
function looksRandom(value: string): boolean {
  if (/^eyJ[\w-]+\.[\w-]+/.test(value)) return true;
  if (/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) return true;
  if (!/^[\w+/=~.-]{20,}$/.test(value)) return false;
  const switches = value.match(/[a-z](?=[0-9])|[0-9](?=[a-z])/gi)?.length ?? 0;
  const mixedCase = /[a-z][A-Z]{2,}|[A-Z][a-z][A-Z]/.test(value);
  return switches >= 3 || (switches >= 1 && mixedCase);
}
