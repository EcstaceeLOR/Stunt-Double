import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serve } from "@hono/node-server";
import { createPuppet } from "@stunt-double/puppet";
import { createRange, issuePass } from "@stunt-double/range";
import type { Observation } from "@stunt-double/shared";
import { DoubleClient } from "../../apps/server/src/doubles/double-client.ts";
import type { Doubles, FilmingDouble } from "../../apps/server/src/doubles/doubles.ts";

/** Practice sites look as if they were here. The name is reserved, so nobody can ever own it. */
export const practiceAddress = (site: string) => `https://${site}.example.com/`;

/**
 * Doubles that are only a browser on this computer, and can go nowhere but the practice sites. For
 * building and testing without Fly. Never for real links: a real Double needs a computer of its own.
 */
export class LocalDoubles implements Doubles {
  readonly #folders = new Map<string, string>();
  readonly #passSecret = randomBytes(32).toString("hex");
  readonly #range = serve({
    fetch: createRange({ passSecret: this.#passSecret }).fetch,
    hostname: "127.0.0.1",
    port: 0,
  });

  template() {
    return Promise.resolve("practice");
  }

  async copy(name: string) {
    this.#folders.set(name, await mkdtemp(join(tmpdir(), "stunt-double-practice-")));
  }

  async wake(name: string): Promise<FilmingDouble> {
    const dir = this.#folders.get(name);
    if (!dir) throw new Error(`${name} was never made`);
    const puppet = createPuppet({
      dir,
      browser: process.env["PUPPET_BROWSER"] ?? "chromium",
      sandbox: process.env["CI"] === undefined,
      allowPrivate: true,
    });
    const client = new DoubleClient({
      address: "http://double.practice",
      secret: randomBytes(32).toString("hex"),
      fetch: (url, init) => Promise.resolve(puppet.request(url, init)),
    });
    await client.claim();

    const { port } = this.#range.address() as AddressInfo;
    const here = `http://127.0.0.1:${port}/`;
    /** Shows the practice address wherever the real one would give the trick away. */
    const disguise = (seen: Observation): Observation =>
      JSON.parse(
        JSON.stringify(seen)
          .replaceAll(new RegExp(`${here}([a-z-]+)/`, "g"), (_, site: string) =>
            practiceAddress(site),
          )
          .replaceAll(/\?pass=[\w.-]+/g, ""),
      ) as Observation;
    return {
      visit: async (request) => {
        const { hostname, pathname } = new URL(request.url);
        const site = /^([a-z-]+)\.example\.com$/.exec(hostname)?.[1];
        if (!site) throw new Error("Practice Doubles only visit practice sites");
        const url = `${here}${site}${pathname}?pass=${issuePass(this.#passSecret)}`;
        return disguise(await client.visit({ ...request, url }));
      },
      act: async (action) => disguise(await client.act(action)),
      finish: () => client.finish(),
      recording: (file) => client.recording(file),
    };
  }

  list() {
    return Promise.resolve([...this.#folders.keys()]);
  }

  async destroy(name: string) {
    const dir = this.#folders.get(name);
    this.#folders.delete(name);
    if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 5 }).catch(() => undefined);
  }

  close() {
    this.#range.close();
  }
}
