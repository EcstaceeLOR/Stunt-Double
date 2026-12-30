import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import {
  DOUBLE_NAME_PREFIX,
  DoublesAccess,
  PUPPET_SERVICE,
  SpritesApi,
  SpritesError,
  TEMPLATE,
} from "@stunt-double/shared/sprites";
import { DoubleLostError } from "../agent/visit.ts";
import { DoubleClient } from "./double-client.ts";
import type { Doubles, FilmingDouble } from "./doubles.ts";

export interface FlyDoublesOptions {
  /** Written by `npm run fly:template`. */
  accessFile: string;
  fetch?: typeof fetch;
  /** Tests do not want to wait. */
  pauseMs?: number;
}

const WAKE_MS = 60_000;
const TRIES = 5;
/** Fly is busy, or the last Double is still on its way out. */
const PASSING = new Set([409, 429, 500, 502, 503, 504]);

/** Doubles on Fly, each one a Sprite copied from the template. */
export class FlyDoubles implements Doubles {
  readonly #options: FlyDoublesOptions;

  constructor(options: FlyDoublesOptions) {
    this.#options = options;
  }

  async template(): Promise<string> {
    return (await this.#access()).checkpoint;
  }

  async copy(name: string, template: string): Promise<void> {
    const api = this.#api((await this.#access()).copyToken);
    await this.#patiently(() => api.copy(TEMPLATE.name, template, name));
  }

  async wake(name: string, signal: AbortSignal): Promise<FilmingDouble> {
    const { fetch: send = fetch, pauseMs = 1000 } = this.#options;
    const address = `http://${PUPPET_SERVICE}--${name}.sprite.internal`;
    const giveUp = AbortSignal.any([signal, AbortSignal.timeout(WAKE_MS)]);
    const answers = () =>
      send(`${address}/healthz`, { signal: giveUp }).then(
        (reply) => reply.ok,
        () => false,
      );
    while (!(await answers())) {
      if (signal.aborted) throw signal.reason;
      if (giveUp.aborted) throw new DoubleLostError(`${name} did not wake up in time`);
      await sleep(pauseMs / 5);
    }
    const double = new DoubleClient({
      address,
      secret: randomBytes(32).toString("hex"),
      fetch: send,
    });
    await double.claim();
    return double;
  }

  /** When Fly stops accepting what lets Home make Doubles. */
  readonly passesEndAt = async (): Promise<number> => Date.parse((await this.#access()).expiresAt);

  async list(): Promise<string[]> {
    return this.#api((await this.#access()).manageToken).spritesNamed(DOUBLE_NAME_PREFIX);
  }

  async destroy(name: string): Promise<void> {
    const api = this.#api((await this.#access()).manageToken);
    await this.#patiently(async () => {
      try {
        await api.destroy(name);
      } catch (error) {
        if (!(error instanceof SpritesError && error.status === 404)) throw error;
      }
    });
  }

  /** Read every time, so a new template or new tokens count from the next visit on. */
  async #access(): Promise<DoublesAccess> {
    try {
      return DoublesAccess.parse(JSON.parse(await readFile(this.#options.accessFile, "utf8")));
    } catch {
      // The cause is left out, because it could quote the tokens.
      throw new Error("Home has not been given its Doubles. Run `npm run fly:template`.");
    }
  }

  #api(token: string): SpritesApi {
    const { fetch: send } = this.#options;
    return new SpritesApi({ token, ...(send ? { fetch: send } : {}) });
  }

  async #patiently(work: () => Promise<void>): Promise<void> {
    const { pauseMs = 1000 } = this.#options;
    for (let tries = 1; ; tries++) {
      try {
        await work();
        return;
      } catch (error) {
        const passing = error instanceof SpritesError && PASSING.has(error.status);
        if (!passing || tries === TRIES) throw error;
        await sleep(pauseMs * tries);
      }
    }
  }
}
