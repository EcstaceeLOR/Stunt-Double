import { Observation, RUN_SECRET_HEADER, VisitSummary } from "@stunt-double/shared";
import type { z } from "zod";
import { DoubleLostError } from "../agent/visit.ts";
import { MAX_VIDEO_BYTES } from "../evidence/media.ts";
import type { FilmingDouble } from "./doubles.ts";

export interface DoubleClientOptions {
  /** Where the Double's browser service answers. */
  address: string;
  /** Known only to Home and this one Double. The first secret it hears is the only one it takes. */
  secret: string;
  fetch?: typeof fetch;
}

/** A slow page can take a while to settle, but a Double that takes longer than this is gone. */
const PATIENCE_MS = 60_000;
/** A screenshot, the page's text and its events, with room to spare. */
const MAX_REPLY_BYTES = 12_000_000;

/**
 * Speaks to the browser on a Double. The Double has been on hostile pages, so its replies are
 * limited in size and checked field by field before anything uses them.
 */
export class DoubleClient implements FilmingDouble {
  readonly #options: DoubleClientOptions;

  constructor(options: DoubleClientOptions) {
    this.#options = options;
  }

  async claim(): Promise<void> {
    await this.#send("/claim", { secret: this.#options.secret });
  }

  async visit(...[request]: Parameters<FilmingDouble["visit"]>): Promise<Observation> {
    return this.#ask("/visit", request, Observation);
  }

  async act(...[action]: Parameters<FilmingDouble["act"]>): Promise<Observation> {
    return this.#ask("/act", action, Observation);
  }

  async finish(): Promise<VisitSummary> {
    return this.#ask("/finish", {}, VisitSummary);
  }

  async recording(file: string): Promise<Uint8Array> {
    return this.#send(`/recordings/${encodeURIComponent(file)}`, null, MAX_VIDEO_BYTES);
  }

  async #ask<Schema extends z.ZodType>(
    path: string,
    body: object,
    reply: Schema,
  ): Promise<z.infer<Schema>> {
    const text = (await this.#send(path, body)).toString("utf8");
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      throw new DoubleLostError(`The Double’s answer to ${path} made no sense`);
    }
    const checked = reply.safeParse(value);
    if (!checked.success) throw new DoubleLostError(`The Double’s answer to ${path} did not fit`);
    return checked.data;
  }

  /** Posts the body, or only asks when there is none. */
  async #send(path: string, body: object | null, limit = MAX_REPLY_BYTES): Promise<Buffer> {
    const { address, secret, fetch: send = fetch } = this.#options;
    try {
      const response = await send(new URL(path, address), {
        headers: { "content-type": "application/json", [RUN_SECRET_HEADER]: secret },
        ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
        redirect: "error",
        signal: AbortSignal.timeout(PATIENCE_MS),
      });
      const content = await readUpTo(response, limit);
      if (!response.ok) throw new Error(`answered ${response.status}`);
      return content;
    } catch (error) {
      const why = error instanceof Error ? error.message : "unknown problem";
      throw new DoubleLostError(`The Double did not answer ${path}: ${why}`, { cause: error });
    }
  }
}

async function readUpTo(response: Response, limit: number): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  // Leaving this loop early also closes the connection.
  for await (const chunk of (response.body ?? []) as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength;
    if (size > limit) throw new Error("sent too much");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
