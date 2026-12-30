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

test("no key or token is written to Home", async () => {
  await setUp();
  const written = JSON.stringify([...fly.stored.values(), ...fly.commands]);
  expect(written).not.toMatch(/api[_-]?key|token|secret/i);
});

test("a version that does not start is replaced by the last one that did", async () => {
  await setUp("good");
  fly.onCommand = (command) => {
    if (command.includes("/healthz")) throw new Error("no answer");
    return "";
  };
  await expect(setUp("bad")).rejects.toThrow("the last one is back");
  expect(running()).toBe("good");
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
