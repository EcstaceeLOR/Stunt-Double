import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { HOME } from "@stunt-double/shared/sprites";
import { z } from "zod";

const Found = z.object({
  match: z.string(),
  connector: z
    .object({
      gateway_base_url: z.string().nullish(),
      manage_url: z.string().nullish(),
      setup_url: z.string().nullish(),
    })
    .nullish(),
});

export type Connection = { name: string; address: string } | { name: string; missing: string };

type Look = (service: string) => Promise<string>;
const askSprite: Look = async (service) =>
  (await promisify(execFile)("sprite-env", ["connectors", "find", service], { timeout: 15_000 }))
    .stdout;

async function ask(name: string, look: Look): Promise<z.infer<typeof Found> | null> {
  try {
    return Found.parse(JSON.parse(await look(name.toLowerCase())));
  } catch {
    return null;
  }
}

/**
 * Which of these are certainly not in use here. One that we can’t find out about is left out, so
 * that people are told about one service too many rather than one too few.
 */
export async function notConnected(names: string[], look: Look = askSprite): Promise<string[]> {
  const found = await Promise.all(names.map((name) => ask(name, look)));
  return names.filter((_, n) => found[n] && found[n].match !== "connected");
}

/** Asks the Sprite whether a service is connected. The keys stay with Fly and never come here. */
export async function findConnection(name: string, look: Look = askSprite): Promise<Connection> {
  const found = await ask(name, look);
  if (!found) return { name, missing: `Could not find out whether ${name} is connected.` };
  const { match, connector } = found;
  if (match === "connected" && connector?.gateway_base_url)
    return { name, address: connector.gateway_base_url };
  if (match === "restricted")
    return {
      name,
      missing: `${name} is connected to Fly, but this Sprite may not use it. Allow the label ${HOME.label}${connector?.manage_url ? ` at ${connector.manage_url}` : " in the Sprites dashboard"}.`,
    };
  return {
    name,
    missing: `${name} is not connected. Set it up at ${connector?.setup_url ?? "the Sprites dashboard, as docs/fly.md describes"}.`,
  };
}
