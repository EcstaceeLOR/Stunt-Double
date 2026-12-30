import { HOME, SpritesApi, TEMPLATE } from "@stunt-double/shared/sprites";
import { beforeEach, expect, test } from "vitest";
import { PretendFly } from "./pretend-fly.ts";
import { setUpHome } from "./set-up-home.ts";

let fly: PretendFly;
beforeEach(() => {
  fly = new PretendFly();
});
const setUp = (id = "aaa", open = false) =>
  setUpHome({
    api: new SpritesApi({ token: "t", fetch: fly.fetch }),
    release: { id, pack: () => Promise.resolve(new Uint8Array([1])) },
    open,
    say: () => undefined,
  });
test("settings of the owner stay until they are changed", async () => {
  const home = (settings = {}) =>
    setUpHome({
      api: new SpritesApi({ token: "t", fetch: fly.fetch }),
      release: { id: "aaa", pack: () => Promise.resolve(new Uint8Array([1])) },
      settings,
      say: () => undefined,
    });
  const env = () => {
    const service = fly.stored.get(`/sprites/${HOME.name}/services/http`);
    return (service as { process: { env: Record<string, string> } }).process.env;
  };
  await home({ DAILY_BUDGET_USD: "2" });
  expect(await home()).toBe(0);
  expect(env()["DAILY_BUDGET_USD"]).toBe("2");
  await home({ DAILY_BUDGET_USD: "3" });
  expect(env()["DAILY_BUDGET_USD"]).toBe("3");
  expect(env()).not.toHaveProperty("KEEP_DAYS");
});

const running = () => {
  const service = fly.stored.get(`/sprites/${HOME.name}/services/http`);
  return (service as { process: { cwd: string } }).process.cwd.split("/").at(-1);
};

test("running it twice changes nothing the second time", async () => {
  expect(await setUp()).toBeGreaterThan(0);
  expect(running()).toBe("aaa");
  const writes = fly.writes;
  expect(await setUp()).toBe(0);
  expect(fly.writes).toBe(writes);
});

test("only Home may call the browser on a Double", async () => {
  await setUp();
  expect(fly.stored.get("/service-grants/puppet/home-drives-doubles")).toMatchObject({
    source: { labels_all: [HOME.label] },
    target: { labels_all: [TEMPLATE.label] },
  });
});

test("Home looks for emails every hour, once there is a mailbox", async () => {
  const hourly = () => fly.stored.get(`/sprites/${HOME.name}/automations/hourly-mail`);
  await setUp();
  expect(hourly()).toBeUndefined();
  fly.connections = [
    ...fly.connections,
    { provider: "agentmail", access_policy: { sprite_labels: [HOME.label], allow_all: false } },
  ];
  expect(await setUp()).toBe(1);
  expect(hourly()).toMatchObject({ when: { expression: "7 * * * *" } });
  expect(await setUp()).toBe(0);
});

test("no key or token is written to Home", async () => {
  await setUp();
  const written = JSON.stringify([...fly.stored.values(), ...fly.commands]);
  expect(written).not.toMatch(/api[_-]?key|token|secret/i);
});

test("a version that does not start is replaced by the last one that did", async () => {
  await setUp("good");
  fly.onCommand = (command) => {
    if (command.includes('"release"')) throw new Error("no answer");
    return "";
  };
  await expect(setUp("bad")).rejects.toThrow("the last one is back");
  expect(running()).toBe("good");
});

test("visits end and Home is saved before an update, and the copy goes once it worked", async () => {
  const saved = () => (fly.stored.get(`/sprites/${HOME.name}/checkpoints`) ?? []) as unknown[];
  await setUp("one");
  expect(fly.commands.join()).not.toContain("changing-over");
  let during = 0;
  fly.onCommand = (command) => {
    if (command.includes('"release"')) during = saved().length;
    return "";
  };
  await setUp("two");
  const [quiet] = fly.commands.filter((command) => command.includes("changing-over"));
  expect(quiet).toContain('"active":[1-9]');
  expect(during).toBe(1);
  expect(saved()).toEqual([]);
});

test("going back uses the version that is still there, and touches no data", async () => {
  await setUp("one");
  await setUp("two");
  const sent = fly.files.length;
  fly.onCommand = (command) =>
    command.startsWith("ls -1dt") ? "/home/sprite/releases/two/\n/home/sprite/releases/one/\n" : "";
  await setUpHome({
    api: new SpritesApi({ token: "t", fetch: fly.fetch }),
    release: { id: "two", pack: () => Promise.reject(new Error("not needed")) },
    back: true,
    say: () => undefined,
  });
  expect(running()).toBe("one");
  expect(fly.files).toHaveLength(sent);
});

test("a backup is made every night once there is a key and a bucket for it", async () => {
  const nightly = () => fly.stored.get(`/sprites/${HOME.name}/automations/nightly-backup`);
  const home = (id: string, settings = {}) =>
    setUpHome({
      api: new SpritesApi({ token: "t", fetch: fly.fetch }),
      release: { id, pack: () => Promise.resolve(new Uint8Array([1])) },
      settings,
      say: () => undefined,
    });
  await home("one", { BACKUP_KEY: "k".repeat(43) });
  expect(nightly()).toBeUndefined();
  await home("one", { BACKUP_BUCKET: "my-backups" });
  expect(nightly()).toMatchObject({ action: { after: "sleep_if_woken" } });
  expect(await home("one")).toBe(0);
  // The next version brings its own.
  await home("two");
  expect(JSON.stringify(nightly())).toContain("releases/two");
});

test("it stops before installing anything if Doubles could use a connector", async () => {
  fly.connections = [{ provider: "claude", access_policy: { allow_all: true } }];
  await expect(setUp()).rejects.toThrow("can be used by Doubles");
  expect(fly.commands).toEqual([]);
});

test("the site is only opened to everyone when asked", async () => {
  const auth = () => {
    const home = fly.stored.get(`/sprites/${HOME.name}`);
    return (home as { url_settings: { auth: string } }).url_settings.auth;
  };
  await setUp();
  expect(auth()).toBe("sprite");
  await setUp("aaa", true);
  expect(auth()).toBe("public");
});
