import {
  type Grant,
  DOUBLES_ACCESS_FILE,
  HOME,
  PUPPET_SERVICE,
  reachesDoubles,
  type Service,
  type SpritesApi,
  TEMPLATE,
} from "@stunt-double/shared/sprites";
import { same } from "./same.ts";

export interface HomeSetup {
  api: SpritesApi;
  release: { id: string; pack: () => Promise<Uint8Array> };
  /** Let anyone open the site. Left out, its present setting stays. */
  open?: boolean;
  /** Values for some of SETTINGS. What is not in here stays as it is on Home. */
  settings?: Partial<Record<(typeof SETTINGS)[number], string>>;
  say: (line: string) => void;
}

/** What whoever runs the server may decide. Everything else is the same for everyone. */
export const SETTINGS = [
  "ALERT_WEBHOOK",
  "DAILY_BUDGET_USD",
  "RUN_BUDGET_USD",
  "DOUBLES_AT_ONCE",
  "KEEP_DAYS",
] as const;

const RELEASES = "/home/sprite/releases";
const PORT = 8080;
const GRANT = "home-drives-doubles";
const ACCESS: Grant = {
  service_name: PUPPET_SERVICE,
  source: { labels_all: [HOME.label] },
  target: { labels_all: [TEMPLATE.label] },
};

/** Brings Home to the state described here, touching only what differs. Returns how much did. */
export async function setUpHome({ api, release, open, settings, say }: HomeSetup): Promise<number> {
  let changes = 0;
  const changed = (what: string) => {
    changes += 1;
    say(`changed  ${what}`);
  };

  let sprite = await api.sprite(HOME.name);
  if (!sprite) {
    sprite = await api.createSprite(HOME.name, [HOME.label]);
    changed("created the Home Sprite");
  }
  if (!sprite.labels?.includes(HOME.label)) {
    await api.addLabels(HOME.name, [HOME.label]);
    changed(`added the label ${HOME.label}`);
  }

  const [service, grant, connectors] = await Promise.all([
    api.service(HOME.name, "http"),
    api.grant(PUPPET_SERVICE, GRANT),
    api.connectors(),
  ]);
  for (const { provider } of connectors.filter(reachesDoubles))
    throw new Error(
      `The ${provider} connector can be used by Doubles. Turn off "Allow all sprites" and limit it to the label ${HOME.label}, then run this again.`,
    );

  if (!same(grant, ACCESS)) {
    await api.setGrant(GRANT, { ...ACCESS, description: "Home drives the browser on each Double" });
    changed("let Home, and nothing else, call the browser on a Double");
  }

  const before = service?.process?.env ?? {};
  const kept = Object.fromEntries(
    SETTINGS.flatMap((name) => {
      const value = settings?.[name] ?? before[name];
      return value ? [[name, value]] : [];
    }),
  );
  const wanted = webService(release.id, sprite.url, kept);
  if (!same(service, wanted)) {
    await install(api, release, say);
    await switchTo(api, release.id, wanted, service);
    changed(`put version ${release.id} live`);
  }

  if (open && sprite.url_settings?.auth !== "public") {
    await api.openToEveryone(HOME.name);
    changed("opened the site to everyone");
  }
  say(`${changes === 0 ? "Nothing to change. " : ""}Home is at ${sprite.url}`);
  return changes;
}

function webService(release: string, url: string, settings: Record<string, string>): Service {
  return {
    description: "The Stunt Double web app",
    endpoint: { port: PORT, protocol: "http" },
    process: {
      shell: "exec node apps/server/src/main.ts",
      cwd: `${RELEASES}/${release}`,
      env: {
        HOST: "0.0.0.0",
        PORT: String(PORT),
        PUBLIC_URL: url,
        DATA_DIR: "/home/sprite/data",
        DOUBLES_FILE: DOUBLES_ACCESS_FILE,
        RELEASE: release,
        ...settings,
      },
    },
    restart: "always",
  };
}

/** Prepares the new version beside the one that is running, so a failure here changes nothing. */
async function install(
  api: SpritesApi,
  { id, pack }: HomeSetup["release"],
  say: HomeSetup["say"],
): Promise<void> {
  const folder = `${RELEASES}/${id}`;
  say(`         sending version ${id}`);
  await api.writeFile(HOME.name, `${folder}.tar.gz`, await pack());
  say("         installing and building it on Home");
  const steps = [
    `rm -rf ${folder}`,
    `mkdir -p ${folder}`,
    `tar -xzf ${folder}.tar.gz -C ${folder}`,
    `rm ${folder}.tar.gz`,
    `cd ${folder}`,
    "npm ci --no-audit --no-fund --loglevel=error",
    "npm run build",
  ];
  await api.run(HOME.name, steps.join(" && "), 300_000);
}

async function switchTo(
  api: SpritesApi,
  release: string,
  wanted: Service,
  before: Service | null,
): Promise<void> {
  await api.setService(HOME.name, "http", wanted);
  const healthy = `for i in $(seq 40); do curl -fsS -m 2 http://127.0.0.1:${PORT}/healthz | grep -qF '"release":"${release}"' && exit 0; sleep 0.5; done; exit 1`;
  try {
    await api.run(HOME.name, healthy);
  } catch (cause) {
    if (before?.process) await api.setService(HOME.name, "http", before);
    throw new Error(
      `Version ${release} did not start${before?.process ? ", so the last one is back" : ""}. See \`fly sprites services logs -s ${HOME.name} http\`.`,
      { cause },
    );
  }
  // The last few versions stay, in case one is needed again.
  await api.run(HOME.name, `ls -1dt ${RELEASES}/*/ | tail -n +4 | xargs -r rm -rf`);
}
