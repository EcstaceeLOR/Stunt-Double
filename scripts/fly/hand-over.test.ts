import { DOUBLES_ACCESS_FILE, HOME, SpritesApi } from "@stunt-double/shared/sprites";
import { beforeEach, expect, test } from "vitest";
import { handOver } from "./hand-over.ts";
import { PretendFly } from "./pretend-fly.ts";

const NOW = Date.parse("2026-12-30T12:00:00Z");
let fly: PretendFly;
let minted: { sprites: Record<string, string[]>; name_prefix: string }[];
let held: { checkpoint: string; expiresAt: string; works: boolean } | null;
let said: string[];

beforeEach(() => {
  fly = new PretendFly();
  minted = [];
  held = null;
  said = [];
  fly.onCommand = (command) => {
    if (command.startsWith("mv"))
      held = { checkpoint: "new", expiresAt: "2027-02-28T12:00:00Z", works: true };
    return command.includes("--argjson works") && held ? JSON.stringify(held) : "";
  };
});
const run = () =>
  handOver({
    api: new SpritesApi({ token: "t", fetch: fly.fetch }),
    mint: (limits) => {
      minted.push(limits as (typeof minted)[number]);
      return Promise.resolve(`hidden-${minted.length}`);
    },
    checkpoint: "new",
    say: (line) => said.push(line),
    now: NOW,
  });

test("Home gets one token that can only copy, and one that can only manage Doubles", async () => {
  await run();
  expect(minted.map(({ name_prefix, sprites }) => [name_prefix, sprites])).toEqual([
    ["double-", { "double-template": ["read", "fork"], "*": ["create"] }],
    ["double-run-", { "*": ["read", "start", "stop", "destroy"] }],
  ]);
});

test("the tokens are only written to a file nobody else can read, and are never shown", async () => {
  await run();
  expect(fly.files).toEqual([
    {
      sprite: HOME.name,
      path: `${DOUBLES_ACCESS_FILE}.new`,
      mode: "0600",
      text: expect.stringContaining("hidden-1") as string,
    },
  ]);
  expect(JSON.stringify([said, fly.commands])).not.toContain("hidden");
});

test("working tokens are kept, and only the saved state is changed", async () => {
  held = { checkpoint: "old", expiresAt: "2027-02-01T00:00:00Z", works: true };
  await run();
  expect(minted).toEqual([]);
  expect(said).toEqual(["changed  Home now copies new"]);
  held = { checkpoint: "new", expiresAt: "2027-02-01T00:00:00Z", works: true };
  await run();
  expect(said.at(-1)).toBe("Home already copies new");
});

test.each([
  ["that end soon", { checkpoint: "new", expiresAt: "2027-01-08T00:00:00Z", works: true }],
  ["that Fly refuses", { checkpoint: "new", expiresAt: "2027-02-01T00:00:00Z", works: false }],
])("tokens %s are replaced", async (_, before) => {
  held = before;
  await run();
  expect(minted).toHaveLength(2);
});
