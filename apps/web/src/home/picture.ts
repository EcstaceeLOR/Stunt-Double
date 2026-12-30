import { readScreenshot } from "../api.ts";

export type Reading = { text: string } | { problem: string };

/** The library’s own types describe it as Node would load it, not as a browser does. */
type ReadCode = (
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
) => { data: string } | null;

const TOO_BIG = 25 * 1024 * 1024;
/** Big enough to read small print on a phone screenshot. */
const LONGEST_SIDE = 1568;

/** Gets the message out of a screenshot, or the link out of a QR code. */
export async function readPicture(file: File): Promise<Reading> {
  if (file.size > TOO_BIG) return { problem: "That picture is too big. Try a screenshot instead." };
  const picture = await createImageBitmap(file).catch(() => null);
  if (!picture) return { problem: "We can’t open that. Use a screenshot or a photo." };

  // Drawing it again leaves behind everything the camera wrote into the file, such as the place.
  const scale = Math.min(1, LONGEST_SIDE / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return { problem: "This browser can’t read pictures. Paste the link instead." };
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();

  // A QR code is read right here, so that picture never leaves the phone.
  const { default: readCode } = (await import("jsqr")) as unknown as { default: ReadCode };
  const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const code = readCode(data, width, height);
  if (code?.data.trim()) return { text: code.data.trim() };

  const jpeg = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, "image/jpeg", 0.88);
  });
  return jpeg ? readScreenshot(jpeg) : { problem: "We can’t open that. Paste the link instead." };
}
