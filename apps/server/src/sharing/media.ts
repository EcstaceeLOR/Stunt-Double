import { open } from "node:fs/promises";
import { Readable } from "node:stream";
import type { Evidence } from "@stunt-double/shared";
import type { Context } from "hono";
import type { EvidenceFiles } from "../store/evidence-files.ts";

/** Sends a picture or a video. Phones only play a video that can be asked for in parts. */
export async function sendMedia(
  c: Context,
  files: EvidenceFiles,
  item: Evidence,
  cacheControl: string,
): Promise<Response> {
  const part = readRange(c.req.header("range"), item.bytes);
  if (part === "outside") return c.body(null, 416, { "content-range": `bytes */${item.bytes}` });
  const { start, end } = part ?? { start: 0, end: item.bytes - 1 };
  const file = await open(files.path(item.sha256));
  return c.body(
    Readable.toWeb(file.createReadStream({ start, end })) as ReadableStream,
    part ? 206 : 200,
    {
      "content-type": item.mediaType,
      "content-length": String(end - start + 1),
      "accept-ranges": "bytes",
      "cache-control": cacheControl,
      ...(part ? { "content-range": `bytes ${start}-${end}/${item.bytes}` } : {}),
    },
  );
}

/** Reads a header such as `bytes=0-1023`. Asking for several parts at once gets the whole file. */
function readRange(
  header: string | undefined,
  size: number,
): { start: number; end: number } | "outside" | null {
  const [, from = "", to = ""] = /^bytes=(\d*)-(\d*)$/.exec(header ?? "") ?? [];
  if (!from && !to) return null;
  const start = from ? Number(from) : Math.max(0, size - Number(to));
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
  return start > end ? "outside" : { start, end };
}
