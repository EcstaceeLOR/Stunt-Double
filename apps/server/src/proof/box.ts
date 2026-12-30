import { z } from "zod";

/** Keeps folders with evidence, and gives each a link that opens without an account. */
export interface Box {
  makeFolder: (name: string) => Promise<string>;
  put: (folder: string, name: string, type: string, content: Uint8Array) => Promise<void>;
  /** Lets anyone with the link look. Box has no links that end by themselves on its free plan. */
  share: (folder: string) => Promise<string>;
  /** Also when it is gone already. */
  remove: (folder: string) => Promise<void>;
}

const PLACE = "Stunt Double evidence";
/** What Box calls the place that everything else is in. */
const TOP = "0";
const PATIENCE_MS = 15_000;
const UPLOAD_MS = 120_000;

const Made = z.object({ id: z.string().regex(/^\d+$/) });
const Taken = z.object({ context_info: z.object({ conflicts: z.array(Made).min(1) }) });
const Linked = z.object({ shared_link: z.object({ url: z.url({ protocol: /^https$/ }) }) });

/** Box, at the address Fly gives. Fly signs in for us, so there is no key here. */
export function openBox(address: string, send: typeof fetch = fetch): Box {
  const ask = (method: string, path: string, body?: object): Promise<Response> =>
    send(`${address.replace(/\/$/, "")}/2.0/${path}`, {
      method,
      ...(body
        ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }
        : {}),
      signal: AbortSignal.timeout(PATIENCE_MS),
    });
  const refused = (reply: Response, what: string) =>
    new Error(`Box answered ${reply.status} instead of ${what}`);

  let place: Promise<string> | undefined;
  /** One folder of ours that all the others are in. Box says which one it is if it’s there already. */
  const findPlace = async (): Promise<string> => {
    const reply = await ask("POST", "folders", { name: PLACE, parent: { id: TOP } });
    if (reply.status === 409)
      return Taken.parse(await reply.json()).context_info.conflicts[0]?.id ?? "";
    if (!reply.ok) throw refused(reply, "making our folder");
    return Made.parse(await reply.json()).id;
  };

  return {
    async makeFolder(name) {
      place ??= findPlace();
      try {
        const reply = await ask("POST", "folders", { name, parent: { id: await place } });
        if (!reply.ok) throw refused(reply, "making a folder");
        return Made.parse(await reply.json()).id;
      } catch (error) {
        // Somebody may have deleted our folder there, so it is looked for again next time.
        place = undefined;
        throw error;
      }
    },
    async put(folder, name, type, content) {
      const form = new FormData();
      // Box wants this one first.
      form.append("attributes", JSON.stringify({ name, parent: { id: folder } }));
      form.append("file", new Blob([new Uint8Array(content)], { type }), name);
      const reply = await send(`${address.replace(/\/$/, "")}/api/2.0/files/content`, {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(UPLOAD_MS),
      });
      if (!reply.ok) throw refused(reply, "keeping a file");
    },
    async share(folder) {
      const reply = await ask("PUT", `folders/${folder}?fields=shared_link`, {
        shared_link: { access: "open", permissions: { can_download: true } },
      });
      if (!reply.ok) throw refused(reply, "giving a link");
      return Linked.parse(await reply.json()).shared_link.url;
    },
    async remove(folder) {
      const reply = await ask("DELETE", `folders/${folder}?recursive=true`);
      if (!reply.ok && reply.status !== 404) throw refused(reply, "deleting a folder");
      // Until then it is only in the bin.
      const emptied = await ask("DELETE", `folders/${folder}/trash`);
      if (!emptied.ok && emptied.status !== 404) throw refused(emptied, "emptying the bin");
    },
  };
}
