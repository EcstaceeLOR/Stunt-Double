import {
  DOUBLE_NAME_PREFIX,
  DOUBLES_ACCESS_FILE as FILE,
  type DoublesAccess,
  HOME,
  type SpritesApi,
  TEMPLATE,
} from "@stunt-double/shared/sprites";
import { z } from "zod";

export interface HandOver {
  api: SpritesApi;
  /** Asks Fly for a new token with these limits. */
  mint: (limits: object) => Promise<string>;
  /** The saved state that passed its test. */
  checkpoint: string;
  say: (line: string) => void;
  now?: number;
}

const DAY = 86_400_000;
const LASTS_DAYS = 60;
const RENEW_DAYS = 14;

/** A limit on names also covers the Sprite being copied, so this one has to fit the template too. */
export const COPY = {
  description: "Stunt Double Home: copy the template",
  name_prefix: "double-",
  sprites: { [TEMPLATE.name]: ["read", "fork"], "*": ["create"] },
};
export const MANAGE = {
  description: "Stunt Double Home: manage Doubles",
  name_prefix: DOUBLE_NAME_PREFIX,
  sprites: { "*": ["read", "start", "stop", "destroy"] },
};

const Held = z.object({
  checkpoint: z.string(),
  expiresAt: z.iso.datetime(),
  works: z.boolean(),
});

/**
 * Tells Home which saved state to copy, and gives it what it needs to do so: one token that can only
 * copy the template, and one that can only look after Doubles. Neither is ever shown or kept here.
 */
export async function handOver({ api, mint, checkpoint, say, now = Date.now() }: HandOver) {
  const held = await whatHomeHolds(api);
  if (held?.works && Date.parse(held.expiresAt) - now > RENEW_DAYS * DAY) {
    if (held.checkpoint === checkpoint) {
      say(`Home already copies ${checkpoint}`);
      return;
    }
    const swap = `umask 077 && jq --arg to '${checkpoint}' '.checkpoint = $to' ${FILE} > ${FILE}.new && mv ${FILE}.new ${FILE}`;
    await api.run(HOME.name, swap);
    say(`changed  Home now copies ${checkpoint}`);
    return;
  }

  const ttl = (LASTS_DAYS * DAY) / 1000;
  const [copyToken, manageToken] = await Promise.all([
    mint({ ...COPY, ttl }),
    mint({ ...MANAGE, ttl }),
  ]);
  const expiresAt = new Date(now + LASTS_DAYS * DAY).toISOString();
  const access: DoublesAccess = { checkpoint, copyToken, manageToken, expiresAt };
  const folder = FILE.slice(0, FILE.lastIndexOf("/"));
  await api.run(HOME.name, `mkdir -p -m 700 ${folder}`);
  await api.writeFile(HOME.name, `${FILE}.new`, Buffer.from(JSON.stringify(access)), "0600");
  await api.run(HOME.name, `mv ${FILE}.new ${FILE}`);
  if (!(await whatHomeHolds(api))?.works)
    throw new Error("Home was given new tokens, but Fly does not accept them");
  say(`changed  let Home make and destroy Doubles until ${expiresAt.slice(0, 10)}`);
}

/** Home tries its own tokens and only says whether they work, so they never leave it. */
async function whatHomeHolds(api: SpritesApi): Promise<z.infer<typeof Held> | null> {
  const status = (token: string, path: string) =>
    `$(jq -r '"authorization: Bearer " + .${token}' ${FILE} | curl -s -m 20 -o /dev/null -w '%{http_code}' -H @- -H 'sprites-api-version: 2026-12-01' https://api.sprites.dev/v1${path})`;
  const script = [
    `[ -f ${FILE} ] || exit 0`,
    `copy=${status("copyToken", `/sprites/${TEMPLATE.name}`)}`,
    `manage=${status("manageToken", "/tokens/self")}`,
    `[ "$copy $manage" = "200 200" ] && works=true || works=false`,
    `jq -c --argjson works $works '{checkpoint, expiresAt, works: $works}' ${FILE}`,
  ];
  const said = await api.run(HOME.name, script.join("; "), 60_000);
  try {
    return Held.parse(JSON.parse(said));
  } catch {
    return null;
  }
}
