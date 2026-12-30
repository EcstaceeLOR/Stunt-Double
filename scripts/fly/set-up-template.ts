import { randomBytes } from "node:crypto";
import { PUPPET_PORT, RUN_SECRET_HEADER } from "@stunt-double/shared";
import {
  DOUBLE_NAME_PREFIX,
  HOME,
  PUPPET_SERVICE,
  type SpritesApi,
  TEMPLATE,
} from "@stunt-double/shared/sprites";

export interface TemplateSetup {
  api: SpritesApi;
  /** Changes when anything on the template should. */
  version: string;
  pack: () => Promise<Uint8Array>;
  say: (line: string) => void;
}

const FOLDER = "/home/sprite/puppet";
/** So that a page in any common language looks the way its makers meant it to. */
const FONTS = ["fonts-noto-core", "fonts-noto-cjk", "fonts-noto-color-emoji"];
/** A page kept online for uses like this. A copy opens it, never the template. */
const HARMLESS_PAGE = { url: "https://example.com/", title: "Example Domain" };

/**
 * Builds the template, saves its state, and approves that state only after a copy of it has worked.
 * Returns the name of the saved state that Doubles are to be copied from.
 */
export async function setUpTemplate({ api, version, pack, say }: TemplateSetup): Promise<string> {
  const sprite =
    (await api.sprite(TEMPLATE.name)) ?? (await api.createSprite(TEMPLATE.name, [TEMPLATE.label]));
  // Every copy keeps these labels, so a wrong one here would give Doubles something they must not have.
  if (sprite.labels?.join() !== TEMPLATE.label)
    throw new Error(`${TEMPLATE.name} must have the label ${TEMPLATE.label} and no other`);

  const name = `puppet-${version}-`;
  const ready = await api.checkpoint(TEMPLATE.name, name);
  if (ready) {
    say(`Nothing to change. Doubles are copied from ${ready}`);
    return ready;
  }

  say("         building the template. This takes a minute or two");
  await build(api, version, await pack());
  const checkpoint = name + Date.now().toString(36);
  await api.saveCheckpoint(TEMPLATE.name, checkpoint, `Browser service, version ${version}`);
  say(`changed  saved the template as ${checkpoint}`);

  try {
    await tryOut(api, checkpoint, say);
  } catch (cause) {
    await api.deleteCheckpoint(TEMPLATE.name, checkpoint);
    throw new Error("A copy of the new template did not work, so it was not kept", { cause });
  }
  say(`Doubles are copied from ${checkpoint}`);
  return checkpoint;
}

async function build(api: SpritesApi, version: string, contents: Uint8Array): Promise<void> {
  const folder = `${FOLDER}-${version}`;
  await api.writeFile(TEMPLATE.name, `${folder}.tar.gz`, contents);
  const steps = [
    `rm -rf ${folder}`,
    `mkdir -p ${folder}`,
    `tar -xzf ${folder}.tar.gz -C ${folder}`,
    `cd ${folder}`,
    "npm ci --omit=dev --no-audit --no-fund --loglevel=error",
    "npx playwright-core install --with-deps --no-shell chromium",
    `sudo apt-get install -y -qq ${FONTS.join(" ")}`,
    `echo ${version} > /home/sprite/template-version`,
  ];
  await api.run(TEMPLATE.name, `(${steps.join(" && ")}) 2>&1`, 480_000);

  await api.setService(TEMPLATE.name, PUPPET_SERVICE, {
    description: "Drives the browser on a Double. Home claims it with a one-run secret first.",
    endpoint: { port: PUPPET_PORT, protocol: "http" },
    process: { shell: "exec node packages/puppet/src/main.ts", cwd: folder },
    // One Double, one visit. If the service stops halfway, the visit is over.
    restart: "never",
  });
  const tidy = [
    `for i in $(seq 60); do curl -fsS -m 2 http://127.0.0.1:${PUPPET_PORT}/healthz && break; sleep 0.5; done | grep -q '"claimed":false'`,
    `ls -1d ${FOLDER}-* | grep -vx ${folder} | xargs -r rm -rf`,
    "npm cache clean --force",
    "sudo apt-get clean",
    "sudo rm -rf /var/lib/apt/lists",
    "rm -rf /home/sprite/.bash_history",
    "sync",
  ];
  await api.run(TEMPLATE.name, `(${tidy.join(" && ")}) 2>&1`, 60_000);
}

/** Copies the template once, opens a page on the copy the way Home will, and destroys the copy. */
async function tryOut(
  api: SpritesApi,
  checkpoint: string,
  say: TemplateSetup["say"],
): Promise<void> {
  const name = `${DOUBLE_NAME_PREFIX}trial-${Date.now().toString(36)}`;
  const started = performance.now();
  try {
    await api.copy(TEMPLATE.name, checkpoint, name);
    const copied = performance.now();
    const ready = Number(await api.run(HOME.name, waitFor(name), 90_000));
    say(
      `         a copy took ${seconds(copied - started)}, and its browser service answered ${seconds(ready)} later`,
    );
    const page = await api.run(HOME.name, visit(name), 90_000);
    if (!page.includes(`"title":"${HARMLESS_PAGE.title}"`))
      throw new Error(`The browser on the copy did not open a page: ${page.slice(0, 300)}`);
    const left = await api.run(name, LEFTOVERS, 60_000);
    if (left.trim()) throw new Error(`The template holds things it must not:\n${left}`);
  } finally {
    await api.destroy(name);
  }
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
const address = (name: string) => `http://${PUPPET_SERVICE}--${name}.sprite.internal`;

/** Prints how many milliseconds went by before the service answered. */
const waitFor = (name: string) =>
  `start=$(date +%s%3N); for i in $(seq 300); do curl -fsS -m 20 ${address(name)}/healthz >/dev/null 2>&1 && { echo $(($(date +%s%3N) - start)); exit 0; }; sleep 0.1; done; echo "It never answered" >&2; exit 1`;

function visit(name: string): string {
  const secret = randomBytes(32).toString("hex");
  const post = (path: string, body: object) =>
    `curl -fsS -m 60 ${address(name)}${path} -H 'content-type: application/json' -H '${RUN_SECRET_HEADER}: ${secret}' -d '${JSON.stringify(body)}'`;
  const page = {
    url: HARMLESS_PAGE.url,
    device: "phone",
    locale: "en-GB",
    timezone: "Europe/London",
  };
  return `${post("/claim", { secret })} >/dev/null && ${post("/visit", page)} | sed 's/"screenshot":"[^"]*"//'`;
}

/** Lists anything on a fresh copy that looks like a key, a token or the traces of browsing. */
const LEFTOVERS = [
  "grep -rIlE 'fm2_[A-Za-z0-9+/=_-]{20}|sk-ant-[A-Za-z0-9_-]{20}|FlyV1 [A-Za-z0-9]{10}' /home/sprite /etc /root --exclude-dir=node_modules --exclude-dir=ms-playwright 2>/dev/null",
  `find /home/sprite -xdev \\( -name Cookies -o -name History -o -name '.bash_history' \\) 2>/dev/null`,
  "true",
].join("; ");
