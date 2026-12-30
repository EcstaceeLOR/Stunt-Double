import { z } from "zod";

/** Keeps files for us. They are locked before they get here, so it can’t read them. */
export interface Box {
  /** Gives back what Box calls the file. */
  put: (name: string, content: Uint8Array) => Promise<string>;
  get: (file: string) => Promise<Uint8Array>;
}

const PLACE = "Stunt Double evidence";
/** What Box calls the place that everything else is in. */
const TOP = "0";
const PATIENCE_MS = 15_000;
const FILE_MS = 120_000;

const Made = z.object({ id: z.string().regex(/^\d+$/) });
const Taken = z.object({ context_info: z.object({ conflicts: z.tuple([Made], Made) }) });
const Kept = z.object({ entries: z.tuple([Made], Made) });

/**
 * Box, at the address Fly gives. Fly signs in for us, so there is no key here. Fly lets us make
 * folders, put files there and read them. It doesn’t let anyone delete or share anything.
 */
export function openBox(address: string, send: typeof fetch = fetch): Box {
  const base = address.replace(/\/$/, "");
  const refused = (reply: Response, what: string) =>
    new Error(`Box answered ${reply.status} instead of ${what}`);

  let place: Promise<string> | undefined;
  /** One folder of ours for everything. If it’s there already, Box says which one it is. */
  const findPlace = async (): Promise<string> => {
    const reply = await send(`${base}/2.0/folders`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: PLACE, parent: { id: TOP } }),
      signal: AbortSignal.timeout(PATIENCE_MS),
    });
    if (reply.status === 409) return Taken.parse(await reply.json()).context_info.conflicts[0].id;
    if (!reply.ok) throw refused(reply, "making our folder");
    return Made.parse(await reply.json()).id;
  };

  return {
    async put(name, content) {
      place ??= findPlace();
      try {
        const form = new FormData();
        // Box wants this one first.
        form.append("attributes", JSON.stringify({ name, parent: { id: await place } }));
        form.append("file", new Blob([new Uint8Array(content)]), name);
        const reply = await send(`${base}/upload/files/content`, {
          method: "POST",
          body: form,
          signal: AbortSignal.timeout(FILE_MS),
        });
        if (!reply.ok) throw refused(reply, "keeping a file");
        return Kept.parse(await reply.json()).entries[0].id;
      } catch (error) {
        // Somebody may have deleted our folder there, so it is looked for again next time.
        place = undefined;
        throw error;
      }
    },
    async get(file) {
      const reply = await send(`${base}/2.0/files/${file}/content`, {
        signal: AbortSignal.timeout(FILE_MS),
      });
      if (!reply.ok) throw refused(reply, "giving a file back");
      return new Uint8Array(await reply.arrayBuffer());
    },
  };
}
