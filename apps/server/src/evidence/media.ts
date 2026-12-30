/** What may be kept, how it has to begin, and how large it may be. */
const KINDS: Record<string, { begins: number[]; maxBytes: number }> = {
  "image/jpeg": { begins: [0xff, 0xd8, 0xff], maxBytes: 3_000_000 },
  "video/webm": { begins: [0x1a, 0x45, 0xdf, 0xa3], maxBytes: 60_000_000 },
  // Written by Home itself, from fields that were already checked.
  "application/json": { begins: [], maxBytes: 2_000_000 },
};

export const MAX_VIDEO_BYTES = 60_000_000;

/** A Double has been on hostile pages, so a file is what it looks like, not what it says it is. */
export function checkMedia(mediaType: string, content: Uint8Array): string | null {
  const kind = KINDS[mediaType];
  if (!kind) return `${mediaType} is not a kind of file that is kept`;
  if (content.byteLength > kind.maxBytes) return "It is too large";
  if (content.byteLength === 0) return "It is empty";
  if (kind.begins.some((byte, index) => content[index] !== byte))
    return `It is not really ${mediaType}`;
  return null;
}
