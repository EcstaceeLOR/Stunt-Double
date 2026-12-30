/** Phones have a share menu of their own. Many computers don’t. */
export const CAN_SEND: boolean = "share" in navigator;

/** Hands a link to the share menu, or copies it where there is none. */
export async function passOn(url: string): Promise<"copied" | null> {
  try {
    if (CAN_SEND) await navigator.share({ url });
    else {
      await navigator.clipboard.writeText(url);
      return "copied";
    }
  } catch {
    // Closing the share sheet is not a problem worth a message.
  }
  return null;
}
