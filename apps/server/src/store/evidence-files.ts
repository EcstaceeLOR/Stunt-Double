import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Sha256 } from "@stunt-double/shared";

/** Evidence on disk, named by the hash of its content so it cannot change without being noticed. */
export class EvidenceFiles {
  readonly #root: string;

  constructor(root: string) {
    this.#root = root;
  }

  path(sha256: string): string {
    const hash = Sha256.parse(sha256);
    return join(this.#root, hash.slice(0, 2), hash);
  }

  async put(content: Uint8Array): Promise<{ sha256: string; bytes: number }> {
    const sha256 = createHash("sha256").update(content).digest("hex");
    const path = this.path(sha256);
    if (!(await exists(path))) {
      await mkdir(dirname(path), { recursive: true });
      // Write then rename, so a crash never leaves half a file under a valid name.
      const partial = `${path}.${randomUUID()}.partial`;
      await writeFile(partial, content);
      await rename(partial, path);
    }
    return { sha256, bytes: content.byteLength };
  }

  async get(sha256: string): Promise<Buffer> {
    const content = await readFile(this.path(sha256));
    if (createHash("sha256").update(content).digest("hex") !== sha256) {
      throw new Error("An evidence file no longer matches its hash");
    }
    return content;
  }

  /** Every file there is, with when it was written. */
  async all(): Promise<{ sha256: string; changedAt: number }[]> {
    const found = await readdir(this.#root, { recursive: true, withFileTypes: true }).catch(
      () => [],
    );
    return Promise.all(
      found
        .filter((entry) => entry.isFile() && Sha256.safeParse(entry.name).success)
        .map(async ({ name }) => ({
          sha256: name,
          changedAt: (await stat(this.path(name))).mtimeMs,
        })),
    );
  }

  async remove(sha256: string): Promise<void> {
    await rm(this.path(sha256), { force: true });
  }
}

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}
