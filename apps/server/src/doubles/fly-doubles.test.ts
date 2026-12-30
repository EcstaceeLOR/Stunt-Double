import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { FlyDoubles } from "./fly-doubles.ts";

let dir: string;
let asked: { line: string; token: string | null }[];
let answers: Response[];
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "stunt-double-fly-"));
  asked = [];
  answers = [];
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function connect(file: object | null = GIVEN) {
  const accessFile = join(dir, "doubles.json");
  if (file) writeFileSync(accessFile, JSON.stringify(file));
  return new FlyDoubles({
    accessFile,
    pauseMs: 1,
    fetch: (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      asked.push({
        line: `${init?.method ?? "GET"} ${url}`,
        token: new Headers(init?.headers).get("authorization"),
      });
      return Promise.resolve(answers.shift() ?? Response.json({}));
    },
  });
}
const GIVEN = {
  checkpoint: "puppet-1",
  copyToken: "copies",
  manageToken: "manages",
  expiresAt: "2027-02-01T00:00:00Z",
};
const busy = () => Response.json({ error: "fork_source_busy" }, { status: 409 });

test("copies from the approved state with one token, and destroys with the other", async () => {
  const doubles = connect();
  expect(await doubles.template()).toBe("puppet-1");
  await doubles.copy("double-run-1", "puppet-1");
  await doubles.destroy("double-run-1");
  expect(asked).toEqual([
    {
      line: "POST https://api.sprites.dev/v1/sprites/double-template/fork",
      token: "Bearer copies",
    },
    { line: "DELETE https://api.sprites.dev/v1/sprites/double-run-1", token: "Bearer manages" },
  ]);
});

test("lists the Doubles there are, without the ones on their way out", async () => {
  answers = [
    Response.json({
      sprites: [
        { name: "double-run-1", status: "suspended" },
        { name: "double-run-2", status: "deleting" },
      ],
    }),
  ];
  expect(await connect().list()).toEqual(["double-run-1"]);
  expect(asked[0]?.line).toContain("prefix=double-run-");
});

test("tries again when Fly is busy, and gives up when it stays that way", async () => {
  answers = [busy(), busy()];
  await connect().copy("double-run-1", "puppet-1");
  expect(asked).toHaveLength(3);
  answers = Array.from({ length: 9 }, busy);
  await expect(connect().copy("double-run-2", "puppet-1")).rejects.toThrow("409");
});

test("a Double that is already gone counts as destroyed, and a refusal does not", async () => {
  answers = [Response.json({}, { status: 404 })];
  await connect().destroy("double-run-1");
  answers = [Response.json({}, { status: 403 })];
  await expect(connect().destroy("double-run-1")).rejects.toThrow("403");
});

test("waits until the Double answers before claiming it", async () => {
  answers = [new Response(null, { status: 503 }), new Response(null, { status: 503 })];
  await connect().wake("double-run-1", new AbortController().signal);
  const address = "http://puppet--double-run-1.sprite.internal";
  expect(asked.map(({ line }) => line)).toEqual([
    ...Array<string>(3).fill(`GET ${address}/healthz`),
    `POST ${address}/claim`,
  ]);
});

test("a cancelled wait ends at once", async () => {
  const signal = AbortSignal.abort(new Error("The visit was cancelled"));
  answers = [new Response(null, { status: 503 })];
  await expect(connect().wake("double-run-1", signal)).rejects.toThrow("cancelled");
});

test("a missing or damaged file says what to do, without quoting it", async () => {
  await expect(connect(null).template()).rejects.toThrow("npm run fly:template");
  const error = await connect({ ...GIVEN, checkpoint: "" })
    .template()
    .catch((e: unknown) => e as Error);
  expect((error as Error).stack).not.toContain("copies");
});
