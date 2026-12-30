import { z } from "zod";

/** The computer that runs the web app, the queue and the agent's brain. */
export const HOME = { name: "stunt-double", label: "stunt-double-home" } as const;
/** The clean computer every Double is copied from. A copy keeps its label. */
export const TEMPLATE = { name: "double-template", label: "double" } as const;
/** Claude may be given to every name that starts with Home's, so a Double's name never can. */
export const DOUBLE_NAME_PREFIX = "double-run-";
export const PUPPET_SERVICE = "puppet";

/** What Home is given so it can make and destroy Doubles. Both tokens can do that and nothing else. */
export const DoublesAccess = z.object({
  /** The one saved state of the template that has passed its test. */
  checkpoint: z.string().min(1),
  copyToken: z.string().min(1),
  manageToken: z.string().min(1),
  expiresAt: z.iso.datetime(),
});
export type DoublesAccess = z.infer<typeof DoublesAccess>;
export const DOUBLES_ACCESS_FILE = "/home/sprite/private/doubles.json";

const Process = z.object({
  argv: z.array(z.string()).nullish(),
  shell: z.string().nullish(),
  cwd: z.string().nullish(),
  env: z.record(z.string(), z.string()).nullish(),
});
export const Service = z.object({
  description: z.string().nullish(),
  endpoint: z.object({ port: z.number(), protocol: z.string() }).nullish(),
  process: Process.nullish(),
  restart: z.string().nullish(),
  public_url: z.string().nullish(),
});
export type Service = z.infer<typeof Service>;

export const Sprite = z.object({
  name: z.string(),
  status: z.string(),
  url: z.string(),
  labels: z.array(z.string()).nullish(),
  url_settings: z.object({ auth: z.string() }).nullish(),
});
export type Sprite = z.infer<typeof Sprite>;

/** Something a Sprite does by itself at certain times, even if it has to wake up for it. */
export const Automation = z.object({
  when: z.object({ type: z.string(), expression: z.string(), timezone: z.string() }),
  action: z.object({
    type: z.string(),
    argv: z.array(z.string()),
    after: z.string(),
    timeout: z.number(),
  }),
});
export type Automation = z.infer<typeof Automation>;

const Checkpoint = z.object({ id: z.string(), create_time: z.iso.datetime() });

export const NetworkRule = z.object({
  domain: z.string().optional(),
  action: z.enum(["allow", "deny"]).optional(),
});
export type NetworkRule = z.infer<typeof NetworkRule>;

const Labels = z.object({ labels_all: z.array(z.string()) });
export const Grant = z.object({ service_name: z.string(), source: Labels, target: Labels });
export type Grant = z.infer<typeof Grant>;

/** Fly answers "200 OK" as soon as it starts on a change. If the change then fails, the last line says so. */
const Failed = z.object({
  type: z.literal("error"),
  error: z.object({ code: z.string(), message: z.string() }),
});
const Finished = z.object({
  type: z.literal("exec"),
  exit_status: z.number(),
  stdout: z.string(),
  stderr: z.string(),
});

const PIECE = 4 * 2 ** 20;

export class SpritesError extends Error {
  override name = "SpritesError";
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface SpritesApiOptions {
  token: string;
  /** Tests answer here. */
  fetch?: typeof fetch;
}

/** The parts of Fly's Sprites API this project uses, with every reply checked. */
export class SpritesApi {
  readonly #options: SpritesApiOptions;

  constructor(options: SpritesApiOptions) {
    // Without this, a missing token would only show up as a puzzling refusal later.
    if (!options.token) throw new Error("The Sprites API needs a token");
    this.#options = options;
  }

  async sprite(name: string): Promise<Sprite | null> {
    return this.#find(`/sprites/${name}`, Sprite);
  }

  /** Sprites whose name starts like this, without the ones already on their way out. */
  async spritesNamed(prefix: string): Promise<string[]> {
    const query = new URLSearchParams({ prefix, max_results: "500" });
    const reply = await this.#json("GET", `/sprites?${query}`);
    return z
      .object({ sprites: z.array(z.object({ name: z.string(), status: z.string() })) })
      .parse(reply)
      .sprites.filter(({ status }) => status !== "deleting")
      .map(({ name }) => name);
  }

  async createSprite(name: string, labels: string[]): Promise<Sprite> {
    return Sprite.parse(await this.#json("POST", "/sprites", { name, labels }));
  }

  async addLabels(name: string, labels: string[]): Promise<void> {
    await this.#send("PUT", `/sprites/${name}`, { add_labels: labels });
  }

  async openToEveryone(name: string): Promise<void> {
    await this.#send("PUT", `/sprites/${name}`, { url_settings: { auth: "public" } });
  }

  async service(sprite: string, name: string): Promise<Service | null> {
    const found = await this.#find(`/sprites/${sprite}/services/${name}`, wrapped(Service));
    return found && found.data;
  }

  async setService(sprite: string, name: string, service: Service): Promise<void> {
    await this.#send("PUT", `/sprites/${sprite}/services/${name}`, service);
  }

  /** Where a Sprite may connect. With no rules, that is everywhere. */
  async networkRules(sprite: string): Promise<NetworkRule[]> {
    const path = `/sprites/${sprite}/policy/network`;
    return (await this.#find(path, z.object({ rules: z.array(NetworkRule) })))?.rules ?? [];
  }

  async setNetworkRules(sprite: string, rules: NetworkRule[]): Promise<void> {
    await this.#send("POST", `/sprites/${sprite}/policy/network`, { rules });
  }

  async restartService(sprite: string, name: string): Promise<void> {
    await this.#send("POST", `/sprites/${sprite}/services/${name}/restart`);
  }

  async automation(sprite: string, name: string): Promise<Automation | null> {
    const found = await this.#find(`/sprites/${sprite}/automations/${name}`, wrapped(Automation));
    return found && found.data;
  }

  async setAutomation(sprite: string, name: string, automation: Automation): Promise<void> {
    await this.#send("PUT", `/sprites/${sprite}/automations/${name}`, automation);
  }

  /** The newest saved state whose name starts like this. */
  async checkpoint(sprite: string, prefix: string): Promise<string | null> {
    return (await this.checkpoints(sprite, prefix))[0] ?? null;
  }

  /** Saved states whose name starts like this, the newest first. */
  async checkpoints(sprite: string, prefix: string): Promise<string[]> {
    const reply = await this.#json("GET", `/sprites/${sprite}/checkpoints`);
    const fitting = z
      .array(Checkpoint)
      .parse(reply)
      .filter(({ id }) => id.startsWith(prefix));
    fitting.sort((a, b) => Date.parse(b.create_time) - Date.parse(a.create_time));
    return fitting.map(({ id }) => id);
  }

  async saveCheckpoint(sprite: string, id: string, comment: string): Promise<void> {
    await this.#send("POST", `/sprites/${sprite}/checkpoint`, { id, comment });
  }

  async deleteCheckpoint(sprite: string, id: string): Promise<void> {
    await this.#send("DELETE", `/sprites/${sprite}/checkpoints/${id}`);
  }

  /** Makes a new Sprite from a saved state. It wakes on its first use. */
  async copy(source: string, checkpoint: string, name: string): Promise<void> {
    const body = { id: checkpoint, new_sprite_name: name };
    await this.#send("POST", `/sprites/${source}/fork`, body);
  }

  async destroy(name: string): Promise<void> {
    await this.#send("DELETE", `/sprites/${name}`);
  }

  async grant(service: string, id: string): Promise<Grant | null> {
    const found = await this.#find(`/service-grants/${service}/${id}`, wrapped(Grant));
    return found && found.data;
  }

  async setGrant(id: string, grant: Grant & { description: string }): Promise<void> {
    await this.#send("POST", "/service-grants", { id, ...grant });
  }

  async connectors(): Promise<Connector[]> {
    const reply = await this.#json("GET", "/oauth/connections");
    return z.object({ connections: z.array(Connector) }).parse(reply).connections;
  }

  async writeFile(
    sprite: string,
    path: string,
    contents: Uint8Array,
    mode = "0644",
  ): Promise<void> {
    const query = new URLSearchParams({ path, mode });
    await this.#send("PUT", `/sprites/${sprite}/fs/write?${query}`, contents);
  }

  /** Fly can’t send a file back, so it comes in pieces, written out as text. */
  async readFile(sprite: string, path: string): Promise<Buffer> {
    const size = Number(await this.run(sprite, `stat -c %s '${path}'`));
    const pieces: Buffer[] = [];
    for (let from = 0; from < size; from += PIECE) {
      const piece = `tail -c +${from + 1} '${path}' | head -c ${PIECE} | base64 -w0`;
      pieces.push(Buffer.from(await this.run(sprite, piece, 120_000), "base64"));
    }
    const whole = Buffer.concat(pieces);
    if (whole.length !== size) throw new SpritesError(0, `${path} did not arrive whole`);
    return whole;
  }

  /** Runs a shell command on a Sprite. A command that fails throws, with the end of what it said. */
  async run(sprite: string, command: string, timeoutMs = 30_000): Promise<string> {
    const body = { command, timeout_ms: timeoutMs };
    const text = await this.#send("POST", `/sprites/${sprite}/exec`, body, timeoutMs + 30_000);
    const last = Finished.safeParse(lastLine(text));
    if (!last.success) throw new SpritesError(0, `A command on ${sprite} did not finish`);
    const { exit_status: status, stdout, stderr } = last.data;
    if (status !== 0) {
      const said = (stderr || stdout).trim().slice(-1500);
      throw new SpritesError(0, `A command on ${sprite} failed (${status}):\n${said}`);
    }
    return stdout;
  }

  async #find<Schema extends z.ZodType>(
    path: string,
    schema: Schema,
  ): Promise<z.infer<Schema> | null> {
    try {
      return schema.parse(await this.#json("GET", path));
    } catch (error) {
      if (error instanceof SpritesError && error.status === 404) return null;
      throw error;
    }
  }

  async #json(method: string, path: string, body?: object): Promise<unknown> {
    return JSON.parse(await this.#send(method, path, body)) as unknown;
  }

  async #send(method: string, path: string, body?: object, patienceMs = 60_000): Promise<string> {
    const { token, fetch: send = fetch } = this.#options;
    const raw = body instanceof Uint8Array;
    const response = await send(`https://api.sprites.dev/v1${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        "sprites-api-version": "2026-12-01",
        ...(body ? { "content-type": raw ? "application/octet-stream" : "application/json" } : {}),
      },
      ...(body ? { body: raw ? Buffer.from(body) : JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(patienceMs),
    });
    const text = await response.text();
    if (!response.ok)
      throw new SpritesError(
        response.status,
        `Fly answered ${response.status} to ${method} ${path}: ${text.slice(0, 300)}`,
      );
    const failed = Failed.safeParse(lastLine(text));
    if (failed.success) {
      const { code, message } = failed.data.error;
      throw new SpritesError(
        code === "not_found" ? 404 : 0,
        `Fly could not finish ${method} ${path}: ${message} (${code})`,
      );
    }
    return text;
  }
}

const wrapped = <Schema extends z.ZodType>(data: Schema) => z.object({ data });

function lastLine(text: string): unknown {
  try {
    return JSON.parse(text.slice(text.trimEnd().lastIndexOf("\n") + 1));
  } catch {
    return null;
  }
}

export const Connector = z.object({
  provider: z.string(),
  access_policy: z
    .object({
      allow_all: z.boolean().nullish(),
      name_prefix: z.string().nullish(),
      sprite_labels: z.array(z.string()).nullish(),
    })
    .nullish(),
});
export type Connector = z.infer<typeof Connector>;

/** Whether a computer that has been on hostile pages could use this connection. It never should. */
export function reachesDoubles({ access_policy: policy }: Connector): boolean {
  if (!policy) return false;
  if (policy.allow_all) return true;
  const { name_prefix: prefix, sprite_labels: labels } = policy;
  if (!prefix && !labels?.length) return false;
  const nameFits =
    !prefix ||
    [TEMPLATE.name, DOUBLE_NAME_PREFIX].some(
      (name) => name.startsWith(prefix) || prefix.startsWith(name),
    );
  return nameFits && (labels ?? []).every((label) => label === TEMPLATE.label);
}
