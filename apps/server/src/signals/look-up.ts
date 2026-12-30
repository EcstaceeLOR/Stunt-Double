import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { connect, type PeerCertificate } from "node:tls";
import { isPublicAddress } from "@stunt-double/shared/addresses";
import { parse } from "tldts";
import { z } from "zod";
import type { FoundSignal } from "./from-visit.ts";

export interface Certificate {
  /** Null when a browser would accept it, otherwise what is wrong with it. */
  problem: string | null;
}

export interface LookUps {
  /** When the domain was registered, or null when the registry doesn’t say. */
  registered: (domain: string) => Promise<Date | null>;
  certificate: (host: string) => Promise<Certificate>;
}

const PATIENCE_MS = 8000;
const DAY = 86_400_000;
const YOUNG_DAYS = 180;

const unknown = (kind: string, summary: string, source: string): FoundSignal => ({
  kind,
  state: "unknown",
  summary,
  source,
  stepId: null,
});

/**
 * What public records say about an address. Asked from Home, because a Double only ever sees
 * certificates that Fly has replaced. Something that can’t be found out is never a good sign.
 */
export async function lookUp(
  host: string,
  { registered, certificate }: LookUps = PUBLIC_RECORDS,
  now = Date.now(),
): Promise<FoundSignal[]> {
  return Promise.all([age(host, registered, now), encryption(host, certificate)]);
}

async function age(
  host: string,
  registered: LookUps["registered"],
  now: number,
): Promise<FoundSignal> {
  const kind = "domain_age";
  const source = "The public register of domains";
  const { domain, isIp, publicSuffix, isPrivate } = parse(host, { allowPrivateDomains: true });
  if (isIp || !domain)
    return {
      ...unknown(
        kind,
        "The link uses a bare number, not a name. Real companies use names.",
        source,
      ),
      state: "warning",
    };
  if (isPrivate)
    return unknown(
      kind,
      `Anyone can make a free page on ${publicSuffix ?? "this service"}, so its age says nothing.`,
      source,
    );
  const date = await registered(domain).catch(() => null);
  if (!date) return unknown(kind, `We couldn’t find out how old ${domain} is.`, source);
  const days = Math.max(0, Math.floor((now - date.getTime()) / DAY));
  const young = days < YOUNG_DAYS;
  return {
    kind,
    source,
    stepId: null,
    state: young ? "warning" : "clear",
    summary: young
      ? `${domain} was only registered ${days < 2 ? "in the last two days" : `${days} days ago`}. Scam addresses are usually new.`
      : `${domain} was registered in ${date.getUTCFullYear()}.`,
  };
}

async function encryption(host: string, certificate: LookUps["certificate"]): Promise<FoundSignal> {
  const kind = "certificate";
  const source = "The site’s security certificate";
  const found = await certificate(host).catch(() => null);
  if (!found) return unknown(kind, "We couldn’t check its security certificate.", source);
  return {
    kind,
    source,
    stepId: null,
    state: found.problem ? "warning" : "clear",
    summary: found.problem
      ? "Its security certificate is broken or belongs to someone else."
      : "Its security certificate is in order. Scam sites can have that too.",
  };
}

const Registration = z.object({
  events: z.array(z.object({ eventAction: z.string(), eventDate: z.string() })),
});

export const PUBLIC_RECORDS: LookUps = {
  async registered(domain) {
    const reply = await fetch(`https://rdap.org/domain/${encodeURIComponent(domain)}`, {
      headers: { accept: "application/rdap+json" },
      signal: AbortSignal.timeout(PATIENCE_MS),
    });
    if (!reply.ok) return null;
    const { events } = Registration.parse(await reply.json());
    const date = new Date(events.find((e) => e.eventAction === "registration")?.eventDate ?? "");
    return Number.isNaN(date.getTime()) ? null : date;
  },

  async certificate(host) {
    // This runs on Home, so a hostile name must not be able to point it at anything private.
    const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
    const address = addresses.find((one) => isPublicAddress(one.address))?.address;
    if (!address) throw new Error("It has no public address");
    return new Promise((resolve, reject) => {
      const socket = connect({
        host: address,
        port: 443,
        ...(isIP(host) ? {} : { servername: host }),
        // Only looked at. Nothing is sent, whether it is good or not.
        rejectUnauthorized: false,
        timeout: PATIENCE_MS,
      });
      socket.once("secureConnect", () => {
        const peer: Partial<PeerCertificate> = socket.getPeerCertificate();
        const why = String(socket.authorizationError as unknown);
        socket.destroy();
        resolve({ problem: socket.authorized && peer.subject ? null : why });
      });
      socket.once("timeout", () => {
        socket.destroy();
        reject(new Error("It took too long"));
      });
      socket.once("error", reject);
    });
  },
};
