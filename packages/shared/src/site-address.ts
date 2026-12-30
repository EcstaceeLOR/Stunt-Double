/** Files a page may offer. None of these endings is one a site can have. */
const FILES = "exe|msi|dmg|apk|pdf|docx?|xlsx?|jpe?g|png|html?";

/**
 * Anything that reads as an address, with whatever comes before and after the name of the site.
 * Also finds the ones that were blurred before.
 */
export const SITE_ADDRESS = new RegExp(
  String.raw`(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[\p{L}\d_•-]+\.)+(?!(?:${FILES})(?![\p{L}\d]))(?:xn--[a-z0-9-]+|\p{L}{2,24})(?![\p{L}\d])(?::\d+)?(?:\/(?:[^\s"'<>”’)]*[^\s"'<>”’).,;:!?])?)?`,
  "giu",
);
