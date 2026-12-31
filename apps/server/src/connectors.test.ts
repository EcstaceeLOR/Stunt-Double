import { expect, test } from "vitest";
import { findConnection, notConnected } from "./connectors.ts";

const says = (reply: object) => () => Promise.resolve(JSON.stringify(reply));

test("a connected service gives the address to call, which holds no key", async () => {
  const address = "http://sprite.internal/v1/gateway/claude/abc";
  const reply = { match: "connected", connector: { gateway_base_url: address } };
  expect(await findConnection("Claude", says(reply))).toEqual({ name: "Claude", address });
});

test("a connector this Sprite may not use says what to allow", async () => {
  const connector = { gateway_base_url: null, manage_url: "https://fly.example/manage" };
  const found = await findConnection("Claude", says({ match: "restricted", connector }));
  expect(found).toMatchObject({
    missing: expect.stringMatching(/stunt-double-home at https:\/\/fly\.example\/manage/) as string,
  });
});

test("a service nobody has connected says where to do it", async () => {
  const reply = { match: "available", connector: { setup_url: "https://fly.example/new" } };
  expect(await findConnection("Claude", says(reply))).toEqual({
    name: "Claude",
    missing: "Claude is not connected. Set it up at https://fly.example/new.",
  });
});

test("only what is certainly not connected counts as not in use", async () => {
  const matches: Record<string, string> = { box: "connected", tigris: "available" };
  const look = (name: string) =>
    name in matches
      ? Promise.resolve(JSON.stringify({ match: matches[name] }))
      : Promise.reject(new Error("no answer"));
  expect(await notConnected(["Box", "Tigris", "AgentMail"], look)).toEqual(["Tigris"]);
});

test("the app still starts when the question itself fails", async () => {
  const broken = () => Promise.reject(new Error("no such command"));
  expect(await findConnection("Claude", broken)).toHaveProperty("missing");
});
