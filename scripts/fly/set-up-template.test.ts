import { HOME, SpritesApi, TEMPLATE } from "@stunt-double/shared/sprites";
import { beforeEach, expect, test } from "vitest";
import { PretendFly } from "./pretend-fly.ts";
import { setUpTemplate } from "./set-up-template.ts";

let fly: PretendFly;
let page: string;
let leftovers: string;
beforeEach(() => {
  fly = new PretendFly();
  page = '{"title":"Example Domain"}';
  leftovers = "";
  fly.onCommand = (command, sprite) => {
    if (command.includes("/visit")) return page;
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
const saved = () => fly.get<{ id: string }[]>(`/sprites/${TEMPLATE.name}/checkpoints`);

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

test("a template with any label but its own is refused, since every Double would get it", async () => {
  await setUp();
  const sprite = fly.get<object>(`/sprites/${TEMPLATE.name}`);
  fly.stored.set(`/sprites/${TEMPLATE.name}`, { ...sprite, labels: [TEMPLATE.label, HOME.label] });
  await expect(setUp("v2")).rejects.toThrow("no other");
});
