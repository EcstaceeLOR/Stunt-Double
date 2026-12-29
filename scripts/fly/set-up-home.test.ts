import { HOME, SpritesApi, TEMPLATE } from "@stunt-double/shared/sprites";
import { beforeEach, expect, test } from "vitest";
import { setUpHome } from "./set-up-home.ts";

/** Just enough of Fly to set Home up on. Its replies have the shape the real ones have. */
class PretendFly {
  readonly stored = new Map<string, unknown>();
  readonly commands: string[] = [];
  writes = 0;
  connections: unknown[] = [
    { provider: "claude", access_policy: { name_prefix: HOME.name, allow_all: false } },
  ];
  /** Releases that crash when started. */
  broken = new Set<string>();

  readonly fetch: typeof fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const path = url.pathname.replace("/v1", "");
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as object) : {};
    if (method === "GET") {
      if (path === "/oauth/connections") return Response.json({ connections: this.connections });
      const found = this.stored.get(path);
      if (!found) return new Response("{}", { status: 404 });
      return Response.json(path === `/sprites/${HOME.name}` ? found : { data: found });
    }
    this.writes += 1;
    if (path.endsWith("/exec")) return this.#run((body as { command: string }).command);
    if (path === "/sprites") {
      const sprite = { ...body, status: "running", url: "https://home.example", url_settings: {} };
      const made = { ...sprite, url_settings: { auth: "sprite" } };
      this.stored.set(`/sprites/${HOME.name}`, made);
      return Response.json(made);
    }
    if (path === "/service-grants") {
      const grant = body as { id: string; service_name: string };
      this.stored.set(`${path}/${grant.service_name}/${grant.id}`, { ...grant, scope: "org" });
      return Response.json({ ...grant, type: "service_grant" });
    }
    const before = this.stored.get(path) as object | undefined;
    if (!before && !path.includes("/services/") && !path.includes("/fs/")) {
      const error = { code: "not_found", message: "Resource not found." };
      return Response.json({ type: "error", error });
    }
    const isSprite = path === `/sprites/${HOME.name}`;
    // Fly fills in fields of its own, which must not look like a difference.
    this.stored.set(
      path,
      isSprite ? { ...before, ...body } : { ...body, desired_state: "running" },
    );
    return Promise.resolve(Response.json({}));
  };

  get running(): string {
    const service = this.stored.get(`/sprites/${HOME.name}/services/http`);
    return (service as { process: { cwd: string } }).process.cwd.split("/").at(-1) ?? "";
  }

  #run(command: string): Response {
    this.commands.push(command);
    const failed = command.includes("/healthz") && this.broken.has(this.running);
    const done = { type: "exec", exit_status: failed ? 1 : 0, stdout: "", stderr: "" };
    return new Response(`${JSON.stringify(done)}\n`);
  }
}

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

test("running it twice changes nothing the second time", async () => {
  expect(await setUp()).toBeGreaterThan(0);
  expect(fly.running).toBe("aaa");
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
  fly.broken.add("bad");
  await expect(setUp("bad")).rejects.toThrow("the last one is back");
  expect(fly.running).toBe("good");
});

test("it stops before installing anything if Doubles could use a connector", async () => {
  fly.connections = [{ provider: "claude", access_policy: { allow_all: true } }];
  await expect(setUp()).rejects.toThrow("can be used by Doubles");
  expect(fly.commands).toEqual([]);
});

test("the site is only opened to everyone when asked", async () => {
  const auth = () =>
    (fly.stored.get(`/sprites/${HOME.name}`) as { url_settings: { auth: string } }).url_settings
      .auth;
  await setUp();
  expect(auth()).toBe("sprite");
  await setUp("aaa", true);
  expect(auth()).toBe("public");
});
