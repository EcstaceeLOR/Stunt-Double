import { expect, test } from "vitest";
import { RUN_SECRET_HEADER } from "@stunt-double/shared";
import { createPuppet } from "./app.ts";

const secret = "s".repeat(43);
const puppet = () => createPuppet({ dir: "unused" });
const post = (body: unknown, headers: Record<string, string> = {}) => ({
  method: "POST",
  body: JSON.stringify(body),
  headers: { "content-type": "application/json", ...headers },
});

test("reports that it is ready and whether it is taken", async () => {
  const app = puppet();
  expect(await (await app.request("/healthz")).json()).toEqual({ ok: true, claimed: false });
  await app.request("/claim", post({ secret }));
  expect(await (await app.request("/healthz")).json()).toEqual({ ok: true, claimed: true });
});

test("only the first claim wins, and only with a long secret", async () => {
  const app = puppet();
  expect((await app.request("/claim", post({ secret: "short" }))).status).toBe(400);
  expect((await app.request("/claim", post({ secret }))).status).toBe(200);
  expect((await app.request("/claim", post({ secret: "x".repeat(43) }))).status).toBe(409);
});

test("nothing works without the secret, before or after a claim", async () => {
  const app = puppet();
  const act = (header?: string) =>
    app.request("/act", post({ do: "back" }, header ? { [RUN_SECRET_HEADER]: header } : {}));
  expect((await act(secret)).status).toBe(403);
  await app.request("/claim", post({ secret }));
  expect((await act()).status).toBe(403);
  expect((await act("x".repeat(43))).status).toBe(403);
  expect((await act(secret)).status).toBe(409);
});

test("requests that come from a web page are refused, even with the secret", async () => {
  const app = puppet();
  await app.request("/claim", post({ secret }));
  for (const header of [{ origin: "https://bad.example" }, { "sec-fetch-mode": "no-cors" }]) {
    const res = await app.request(
      "/act",
      post({ do: "back" }, { ...header, [RUN_SECRET_HEADER]: secret }),
    );
    expect(res.status).toBe(403);
  }
});

test.each([
  { do: "evaluate", script: "alert(1)" },
  { do: "shell", command: "ls" },
  { do: "click", ref: "body > a" },
  { do: "click", ref: "e1", script: "alert(1)" },
  { do: "type", ref: "e1", text: "x".repeat(201) },
  { do: "wait", seconds: 600 },
  null,
])("%j is not an action", async (action) => {
  const app = puppet();
  await app.request("/claim", post({ secret }));
  const res = await app.request("/act", post(action, { [RUN_SECRET_HEADER]: secret }));
  expect(res.status).toBe(400);
});

test.each(["file:///etc/passwd", "javascript:alert(1)", "chrome://settings", "nonsense"])(
  "%s is not a place to visit",
  async (url) => {
    const app = puppet();
    await app.request("/claim", post({ secret }));
    const visit = { url, device: "phone", locale: "en-GB", timezone: "Europe/London" };
    const res = await app.request("/visit", post(visit, { [RUN_SECRET_HEADER]: secret }));
    expect(res.status).toBe(400);
  },
);

test("a recording can only be one from this visit", async () => {
  const app = puppet();
  await app.request("/claim", post({ secret }));
  for (const file of ["video-0.webm", "..%2F..%2Fetc%2Fpasswd"]) {
    const res = await app.request(`/recordings/${file}`, {
      headers: { [RUN_SECRET_HEADER]: secret },
    });
    expect(res.status).toBe(404);
  }
});
