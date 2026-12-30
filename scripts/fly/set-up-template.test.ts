import { HOME, SpritesApi, TEMPLATE } from "@stunt-double/shared/sprites";
import { beforeEach, expect, test } from "vitest";
import { PretendFly } from "./pretend-fly.ts";
import { setUpTemplate } from "./set-up-template.ts";

let fly: PretendFly;
let page: string;
let leftovers: string;
let network: { what: string; ok: boolean; saw: string | null }[];
beforeEach(() => {
  fly = new PretendFly();
  const url = "https://home.example";
  fly.stored.set(`/sprites/${HOME.name}`, { name: HOME.name, status: "running", url });
  fly.stored.set(`/sprites/${HOME.name}/services/http`, { public_url: "https://long.example" });
  network = Array.from({ length: 12 }, (_, n) => ({ what: `check ${n}`, ok: true, saw: null }));
  page = '{"title":"Example Domain"}';
  leftovers = "";
  fly.onCommand = (command, sprite) => {
    if (command.includes("/visit")) return page;
    if (command.includes("check-network")) return JSON.stringify(network);
    if (command.includes("/healthz")) return "900";
    return sprite === TEMPLATE.name ? "" : leftovers;
  };
});
const setUp = (version = "v1") =>
  setUpTemplate({
    api: new SpritesApi({ token: "t", fetch: fly.fetch }),
    version,
    pack: () => Promise.resolve(new Uint8Array([1])),
    say: () => undefined,
  });
const saved = () => fly.stored.get(`/sprites/${TEMPLATE.name}/checkpoints`);

test("building it again changes nothing until the contents change", async () => {
  const first = await setUp();
  const writes = fly.writes;
  expect(await setUp()).toBe(first);
  expect(fly.writes).toBe(writes);
  expect(await setUp("v2")).not.toBe(first);
});

test("the template itself never opens a page, and the copy that did is destroyed", async () => {
  await setUp();
  const visits = fly.commands.filter((line) => line.includes("/visit"));
  expect(visits).toHaveLength(1);
  // Home asks, and the copy opens the page.
  expect(visits[0]).toMatch(new RegExp(`^${HOME.name}: .*puppet--double-run-trial-`));
  expect(fly.destroyed).toEqual([expect.stringMatching(/^double-run-trial-/)]);
});

test("a template whose copy cannot open a page is not kept", async () => {
  page = '{"title":""}';
  await expect(setUp()).rejects.toThrow("was not kept");
  expect(saved()).toEqual([]);
  expect(fly.destroyed).toHaveLength(1);
});

test("a template that holds a key or browsing history is not kept", async () => {
  leftovers = "/home/sprite/.config/History\n";
  await expect(setUp()).rejects.toThrow("was not kept");
  expect(saved()).toEqual([]);
});

test("a template whose copy can go where it must not is not kept", async () => {
  network.push({ what: "send mail on port 25", ok: false, saw: "connected" });
  const error = await setUp().catch((e: unknown) => e as Error);
  expect(String((error as Error).cause)).toContain("send mail on port 25: connected");
  expect(saved()).toEqual([]);
  expect(fly.destroyed).toHaveLength(1);
});

test("a Double may open any site but Home, and the rules come before anything is installed", async () => {
  fly.onCommand = () => {
    throw new Error("stop here");
  };
  await expect(setUp()).rejects.toThrow("stop here");
  expect(fly.stored.get(`/sprites/${TEMPLATE.name}/policy/network`)).toEqual({
    rules: [
      { domain: "*", action: "allow" },
      { domain: "home.example", action: "deny" },
      { domain: "long.example", action: "deny" },
    ],
  });
});

test("new rules are tested on a new copy, even when the contents are the same", async () => {
  const first = await setUp();
  fly.stored.set(`/sprites/${TEMPLATE.name}/policy/network`, { rules: [] });
  expect(await setUp()).toBe(first);
  expect(fly.destroyed).toHaveLength(2);
});

test("a template with any label but its own is refused, since every Double would get it", async () => {
  await setUp();
  const sprite = fly.stored.get(`/sprites/${TEMPLATE.name}`) as object;
  fly.stored.set(`/sprites/${TEMPLATE.name}`, { ...sprite, labels: [TEMPLATE.label, HOME.label] });
  await expect(setUp("v2")).rejects.toThrow("no other");
});
