import {
  type Automation,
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
  /** Leave the new version alone and go back to the one that ran before. */
  back?: boolean;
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
  "BACKUP_KEY",
  "BACKUP_BUCKET",
  "WORKOS_CLIENT_ID",
] as const;

const RELEASES = "/home/sprite/releases";
const DATA = "/home/sprite/data";
const PORT = 8080;
const HEALTH = `curl -fsS -m 2 http://127.0.0.1:${PORT}/healthz`;
const GRANT = "home-drives-doubles";
const ACCESS: Grant = {
  service_name: PUPPET_SERVICE,
  source: { labels_all: [HOME.label] },
  target: { labels_all: [TEMPLATE.label] },
};

/** Brings Home to the state described here, touching only what differs. Returns how much did. */
export async function setUpHome(setup: HomeSetup): Promise<number> {
  const { api, open, back, settings, say } = setup;
  let { release } = setup;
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

  if (back) {
    const [last] = (await api.run(HOME.name, `ls -1dt ${RELEASES}/*/`))
      .split("\n")
      .map((folder) => folder.split("/").at(-2))
      .filter((id) => id && id !== service?.process?.env?.["RELEASE"]);
    if (!last) throw new Error("There is no version to go back to.");
    release = { id: last, pack: () => Promise.reject(new Error("It is there already")) };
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
    if (!back) await install(api, release, say);
    await switchTo({ api, release: release.id, wanted, before: service, say });
    changed(`put version ${release.id} live`);
  }

  if (kept["BACKUP_KEY"] && kept["BACKUP_BUCKET"]) {
    const nightly = nightlyBackup(wanted);
    if (!same(await api.automation(HOME.name, NIGHTLY), nightly)) {
      await api.setAutomation(HOME.name, NIGHTLY, nightly);
      changed("made a backup for every night");
    }
  }

  if (connectors.some(({ provider }) => /agentmail/i.test(provider))) {
    if (!same(await api.automation(HOME.name, HOURLY), LOOK_FOR_MAIL)) {
      await api.setAutomation(HOME.name, HOURLY, LOOK_FOR_MAIL);
      changed("made Home look for emails every hour");
    }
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
        DATA_DIR: DATA,
        DOUBLES_FILE: DOUBLES_ACCESS_FILE,
        RELEASE: release,
        ...settings,
      },
    },
    restart: "always",
  };
}

const HOURLY = "hourly-mail";
/** A new email knocks by itself. This is for when that knock was missed, and nobody is around. */
const LOOK_FOR_MAIL: Automation = {
  when: { type: "cron", expression: "7 * * * *", timezone: "UTC" },
  action: {
    type: "exec",
    argv: ["/bin/sh", "-c", `curl -fsS -m 20 -X POST http://127.0.0.1:${PORT}/api/mail`],
    after: "none",
    timeout: 60,
  },
};

const NIGHTLY = "nightly-backup";

/** Fly wakes Home for it if it has to, with nobody around. */
function nightlyBackup({ process }: Service): Automation {
  const { DATA_DIR, BACKUP_KEY, BACKUP_BUCKET } = process?.env ?? {};
  const command = `cd ${process?.cwd} && DATA_DIR='${DATA_DIR}' BACKUP_KEY='${BACKUP_KEY}' BACKUP_BUCKET='${BACKUP_BUCKET}' node apps/server/src/backup/run.ts --outside`;
  return {
    when: { type: "cron", expression: "30 2 * * *", timezone: "UTC" },
    action: {
      type: "exec",
      argv: ["/bin/sh", "-c", command],
      after: "sleep_if_woken",
      timeout: 1200,
    },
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

/** Longer than any visit is allowed to take. */
const VISIT_SECONDS = 240;

interface Switch {
  api: SpritesApi;
  release: string;
  wanted: Service;
  before: Service | null;
  say: HomeSetup["say"];
}

async function switchTo({ api, release, wanted, before, say }: Switch): Promise<void> {
  const saved = `home-before-${release}-${Date.now().toString(36)}`;
  if (before?.process) {
    say("         letting visits end, and saving Home as it is");
    // New visits wait in line. They start once the new version is there.
    const quiet = `touch ${DATA}/changing-over; for i in $(seq ${VISIT_SECONDS / 2}); do ${HEALTH} | grep -q '"active":[1-9]' || exit 0; sleep 2; done`;
    await api.run(HOME.name, quiet, (VISIT_SECONDS + 20) * 1000);
    await api.saveCheckpoint(HOME.name, saved, `Before version ${release}`);
  }
  await api.setService(HOME.name, "http", wanted);
  const healthy = `for i in $(seq 40); do ${HEALTH} | grep -qF '"release":"${release}"' && exit 0; sleep 0.5; done; exit 1`;
  try {
    await api.run(HOME.name, healthy);
  } catch (cause) {
    if (before?.process) {
      await api.setService(HOME.name, "http", before);
      await api.run(HOME.name, `rm -f ${DATA}/changing-over`);
      say(`note     Home as it was before is saved as ${saved}`);
    }
    throw new Error(
      `Version ${release} did not start${before?.process ? ", so the last one is back" : ""}. See \`fly sprites services logs -s ${HOME.name} http\`.`,
      { cause },
    );
  }
  // It holds people’s visits, so it only stays for as long as the update may still fail.
  for (const id of await api.checkpoints(HOME.name, "home-before-"))
    await api.deleteCheckpoint(HOME.name, id);
  // The last few versions stay, in case one is needed again.
  await api.run(HOME.name, `ls -1dt ${RELEASES}/*/ | tail -n +4 | xargs -r rm -rf`);
}
