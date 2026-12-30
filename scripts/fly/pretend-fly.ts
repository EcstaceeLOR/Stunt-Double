import { HOME } from "@stunt-double/shared/sprites";

/**
 * Just enough of Fly for the tests to set Sprites up on. It keeps what it is told and says it back,
 * in the shape the real replies have.
 */
export class PretendFly {
  readonly stored = new Map<string, unknown>();
  /** Every command, as `name: command`. */
  readonly commands: string[] = [];
  readonly destroyed: string[] = [];
  readonly files: { sprite: string; path: string; mode: string; text: string }[] = [];
  writes = 0;
  connections: unknown[] = [
    { provider: "claude", access_policy: { name_prefix: HOME.name, allow_all: false } },
  ];
  /** Decides what a command prints, or that it fails when this throws. */
  onCommand: (command: string, sprite: string) => string = () => "";

  readonly fetch: typeof fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const path = url.pathname.replace("/v1", "");
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as object) : {};
    if (method !== "GET") this.writes += 1;
    if (path.endsWith("/fs/write"))
      this.files.push({
        sprite: path.split("/")[2] ?? "",
        path: url.searchParams.get("path") ?? "",
        mode: url.searchParams.get("mode") ?? "",
        text: init?.body instanceof Uint8Array ? Buffer.from(init.body).toString() : "",
      });
    return Promise.resolve(method === "GET" ? this.#read(path) : this.#write(method, path, body));
  };

  #read(path: string): Response {
    if (path === "/oauth/connections") return Response.json({ connections: this.connections });
    if (path.endsWith("/checkpoints")) return Response.json(this.stored.get(path) ?? []);
    const found = this.stored.get(path);
    if (!found) return new Response("{}", { status: 404 });
    const bare = isSprite(path) || path.endsWith("/policy/network");
    return Response.json(bare ? found : { data: found });
  }

  #write(method: string, path: string, body: object): Response {
    const [, , sprite = "", part, item] = path.split("/");
    if (part === "exec") return this.#run(sprite, (body as { command: string }).command);
    if (path === "/sprites") return this.#create(body as { name: string });
    if (part === "fork") {
      const { new_sprite_name: name } = body as { new_sprite_name: string };
      this.#create({ ...(this.stored.get(`/sprites/${sprite}`) as object), name });
      return Response.json({ type: "fork" });
    }
    const checkpoints = `/sprites/${sprite}/checkpoints`;
    const saved = (this.stored.get(checkpoints) ?? []) as { id: string }[];
    if (part === "checkpoint") {
      const create_time = new Date(Date.now() + saved.length).toISOString();
      this.stored.set(checkpoints, [...saved, { ...body, create_time }]);
      return Response.json({ type: "complete" });
    }
    if (method === "DELETE") {
      if (part === "checkpoints")
        this.stored.set(
          checkpoints,
          saved.filter(({ id }) => id !== item),
        );
      else {
        this.stored.delete(path);
        this.destroyed.push(sprite);
      }
      return new Response(null, { status: 204 });
    }
    if (path === "/service-grants") {
      const grant = body as { id: string; service_name: string };
      this.stored.set(`${path}/${grant.service_name}/${grant.id}`, { ...grant, scope: "org" });
      return Response.json({ ...grant, type: "service_grant" });
    }
    if (part === "fs") return Response.json({});
    if (part === "policy") {
      this.stored.set(path, body);
      return Response.json(body);
    }
    const before = this.stored.get(path) as object | undefined;
    if (!before && part !== "services" && part !== "automations") {
      // Fly says "200 OK" first and finds out afterwards.
      const error = { code: "not_found", message: "Resource not found." };
      return Response.json({ type: "error", error });
    }
    // Fly fills in fields of its own, which must not look like a difference.
    const added = { desired_state: "running", public_url: `https://${item}--${sprite}.example` };
    const next = isSprite(path) ? { ...before, ...body } : { ...body, ...added };
    this.stored.set(path, next);
    return Response.json({});
  }

  #create(sprite: { name: string }): Response {
    const made = {
      ...sprite,
      status: "running",
      url: `https://${sprite.name}.example`,
      url_settings: { auth: "sprite" },
    };
    this.stored.set(`/sprites/${sprite.name}`, made);
    return Response.json(made);
  }

  #run(sprite: string, command: string): Response {
    this.commands.push(`${sprite}: ${command}`);
    const done = { type: "exec", exit_status: 0, stdout: "", stderr: "" };
    try {
      done.stdout = this.onCommand(command, sprite);
    } catch (error) {
      done.exit_status = 1;
      done.stderr = String(error);
    }
    return new Response(`${JSON.stringify(done)}\n`);
  }
}

const isSprite = (path: string) => /^\/sprites\/[^/]+$/.test(path);
