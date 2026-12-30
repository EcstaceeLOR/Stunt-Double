import { createHash } from "node:crypto";
import { openAsBlob } from "node:fs";

const PATIENCE_MS = 10 * 60_000;

/**
 * Keeps a locked backup in a Tigris bucket, then reads it back to be sure. `address` is the one Fly
 * gives, and Fly adds the key. There is one file for each day of the week, so no backup is ever
 * older than seven days, and nothing has to be allowed to list or delete.
 */
export async function keepInTigris(
  address: string,
  bucket: string,
  path: string,
  now = new Date(),
): Promise<string> {
  const day = now.toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" }).toLowerCase();
  const url = `${address.replace(/\/$/, "")}/${encodeURIComponent(bucket)}/stunt-double-${day}.sealed`;
  const file = await openAsBlob(path);
  const signal = AbortSignal.timeout(PATIENCE_MS);
  const put = await fetch(url, { method: "PUT", body: file, signal });
  if (!put.ok) throw new Error(`Tigris answered ${put.status} when it was given the backup`);
  const back = await fetch(url, { signal });
  if (!back.ok) throw new Error(`Tigris answered ${back.status} when the backup was read back`);
  if ((await hashOf(back.body)) !== (await hashOf(file.stream())))
    throw new Error("The backup in Tigris is not the one that was sent");
  return `stunt-double-${day}.sealed`;
}

async function hashOf(contents: AsyncIterable<Uint8Array> | null): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of contents ?? []) hash.update(chunk);
  return hash.digest("hex");
}
