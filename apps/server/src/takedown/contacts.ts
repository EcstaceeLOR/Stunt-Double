import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import type { Takedown } from "@stunt-double/shared";
import { isPublicAddress } from "@stunt-double/shared/addresses";
import { parse } from "tldts";
import { z } from "zod";

type Contact = Takedown["contacts"][number];
export type FindContacts = (host: string) => Promise<Contact[]>;

/** Somebody in a public register: a company, or a desk within it. */
interface Entity {
  roles?: string[] | undefined;
  /** Their card, as a list of `[name, options, type, value]`. */
  vcardArray?: [string, unknown[][]] | undefined;
  entities?: Entity[] | undefined;
}
const Entity: z.ZodType<Entity> = z.object({
  roles: z.array(z.string()).optional(),
  vcardArray: z.tuple([z.string(), z.array(z.array(z.unknown()))]).optional(),
  entities: z.lazy(() => z.array(Entity)).optional(),
});
const Register = z.object({ name: z.string().optional(), entities: z.array(Entity).default([]) });
type Register = z.infer<typeof Register>;

const onCard = (entity: Entity | undefined, field: string): string | undefined => {
  const value = entity?.vcardArray?.[1].find(([name]) => name === field)?.[3];
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
};

/** The address for complaints, wherever in the register it is. */
function abuseEmail(entities: Entity[]): string | null {
  for (const entity of entities) {
    const email = entity.roles?.includes("abuse") ? onCard(entity, "email") : undefined;
    const found = z.email().safeParse(email).data ?? abuseEmail(entity.entities ?? []);
    if (found) return found;
  }
  return null;
}

const withRole = ({ entities }: Register, role: string): Entity | undefined =>
  entities.find(({ roles }) => roles?.includes(role));

const PATIENCE_MS = 8000;
export type AskRegister = (path: string) => Promise<unknown>;

const askRegister: AskRegister = async (path) => {
  const reply = await fetch(`https://rdap.org/${path}`, {
    headers: { accept: "application/rdap+json" },
    signal: AbortSignal.timeout(PATIENCE_MS),
  });
  if (!reply.ok) throw new Error(`The register answered ${reply.status}`);
  return reply.json();
};

const publicAddress = async (host: string): Promise<string | undefined> => {
  const found = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  return found.find(({ address }) => isPublicAddress(address))?.address;
};

/** Who hosts a site and who sold its name, as far as the public registers say. */
export const findContacts =
  (ask: AskRegister = askRegister, resolve = publicAddress): FindContacts =>
  async (host) => {
    const hosting = async (): Promise<Contact | null> => {
      const address = await resolve(host);
      if (!address) return null;
      const register = Register.parse(await ask(`ip/${address}`));
      const email = abuseEmail(register.entities);
      const name = onCard(withRole(register, "registrant"), "fn") ?? register.name;
      return email === null
        ? null
        : { role: "host", name: (name ?? "The hosting company").slice(0, 100), email };
    };
    const selling = async (): Promise<Contact | null> => {
      const { domain, isIp, isPrivate } = parse(host, { allowPrivateDomains: true });
      // Free pages have no seller of their own. There, only the host can do something.
      if (!domain || isIp || isPrivate) return null;
      const register = Register.parse(await ask(`domain/${encodeURIComponent(domain)}`));
      const registrar = withRole(register, "registrar");
      const email = abuseEmail(registrar ? [registrar] : []);
      const name = onCard(registrar, "fn") ?? "The seller of the address";
      return email === null ? null : { role: "registrar", name: name.slice(0, 100), email };
    };
    const found = await Promise.all([hosting, selling].map((find) => find().catch(() => null)));
    return found.filter((contact) => contact !== null);
  };
