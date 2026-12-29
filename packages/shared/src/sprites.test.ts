import { expect, test } from "vitest";
import { DOUBLE_NAME_PREFIX, HOME, reachesDoubles, SpritesApi, TEMPLATE } from "./sprites.ts";

test("no Double can be mistaken for Home, which Claude is given to by name", () => {
  for (const name of [TEMPLATE.name, DOUBLE_NAME_PREFIX])
    expect(name.startsWith(HOME.name)).toBe(false);
  expect(TEMPLATE.label).not.toBe(HOME.label);
});

test.each([
  ["everyone", { allow_all: true }, true],
  ["Home's name", { name_prefix: HOME.name }, false],
  ["Home's label", { sprite_labels: [HOME.label] }, false],
  ["the Doubles' label", { sprite_labels: [TEMPLATE.label] }, true],
  ["a name every Double starts with", { name_prefix: "double-" }, true],
  ["a name some Doubles start with", { name_prefix: `${DOUBLE_NAME_PREFIX}a` }, true],
  ["Doubles by name, but Home by label", { name_prefix: "d", sprite_labels: [HOME.label] }, false],
  ["nobody", {}, false],
])("a connector open to %s", (_who, access_policy, reaches) => {
  expect(reachesDoubles({ provider: "claude", access_policy })).toBe(reaches);
});

const answering = (status: number, body: string) =>
  new SpritesApi({ token: "t", fetch: () => Promise.resolve(new Response(body, { status })) });
const finished = (exit_status: number, stdout = "", stderr = "") =>
  `{"type":"exec_status"}\n${JSON.stringify({ type: "exec", exit_status, stdout, stderr })}\n`;

test("a command's output comes back, and its failure is an error that says why", async () => {
  await expect(answering(200, finished(0, "hello")).run("s", "x")).resolves.toBe("hello");
  await expect(answering(200, finished(1, "", "no space left")).run("s", "x")).rejects.toThrow(
    "no space left",
  );
  await expect(answering(200, '{"type":"exec_status"}\n').run("s", "x")).rejects.toThrow(
    "did not finish",
  );
});

test("a change that fails after Fly has said OK is still an error", async () => {
  const reply = {
    type: "error",
    error: { code: "storage_busy", message: "Try again.", details: {} },
  };
  const late = `{"type":"started"}\n${JSON.stringify(reply)}\n`;
  await expect(answering(200, late).addLabels("s", ["a"])).rejects.toThrow("storage_busy");
});

test("a Sprite that does not exist is null, and any other refusal is an error", async () => {
  await expect(answering(404, "{}").sprite("s")).resolves.toBeNull();
  await expect(answering(403, "not allowed").sprite("s")).rejects.toThrow("not allowed");
});

test("a missing token is caught at once", () => {
  expect(() => new SpritesApi({ token: "" })).toThrow("needs a token");
});
