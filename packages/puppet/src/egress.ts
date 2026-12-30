import { createHash, X509Certificate } from "node:crypto";
import { readFile } from "node:fs/promises";

/**
 * Fly limits where a Double may connect. To do that it opens secure traffic and signs it again with
 * a certificate made for that one Sprite, which Chromium does not know. This names that certificate
 * and no other. It can change whenever the Sprite starts, so it is read again for every browser.
 */
export async function trustEgressProxy(
  certificate = "/.fly/run/egress/egress-ca.pem",
): Promise<string[]> {
  const pem = await readFile(certificate).catch(() => null);
  if (!pem) return [];
  const key = new X509Certificate(pem).publicKey.export({ type: "spki", format: "der" });
  const fingerprint = createHash("sha256").update(key).digest("base64");
  return [`--ignore-certificate-errors-spki-list=${fingerprint}`];
}
