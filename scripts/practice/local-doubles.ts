import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPuppet } from "@stunt-double/puppet";
import { practiceSite } from "@stunt-double/shared/practice";
import { DoubleClient } from "../../apps/server/src/doubles/double-client.ts";
import type { Doubles, FilmingDouble } from "../../apps/server/src/doubles/doubles.ts";

/**
 * Doubles that are only a browser on this computer, and can go nowhere but the practice sites. For
 * building and testing without Fly. Never for real links: a real Double needs a computer of its own.
 */
export class LocalDoubles implements Doubles {
  readonly #folders = new Map<string, string>();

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
    });
    const client = new DoubleClient({
      address: "http://double.practice",
      secret: randomBytes(32).toString("hex"),
      fetch: (url, init) => Promise.resolve(puppet.request(url, init)),
    });
    await client.claim();
    return {
      visit: (request) => {
        if (!practiceSite(request.url))
          throw new Error("This computer only opens practice sites. Real links need Fly.");
        return client.visit(request);
      },
      act: (action) => client.act(action),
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
}
