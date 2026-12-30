import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  type KeyObject,
} from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { publicHalf } from "../../apps/server/src/backup/seal.ts";

/** Only on the computer of whoever runs the site. Home gets the half that can lock, not unlock. */
export const KEY_FILE = resolve("data/backup-key.pem");

export const loadKey = (): KeyObject | null =>
  existsSync(KEY_FILE) ? createPrivateKey(readFileSync(KEY_FILE)) : null;

export function makeKey(): KeyObject {
  const { privateKey } = generateKeyPairSync("x25519");
  mkdirSync(dirname(KEY_FILE), { recursive: true });
  writeFileSync(KEY_FILE, privateKey.export({ type: "pkcs8", format: "pem" }), {
    mode: 0o600,
    flag: "wx",
  });
  console.log(`note     made a key for your backups: ${KEY_FILE}`);
  console.log(
    "         Keep a copy somewhere safe. Without it, nobody can open them. Not even you.",
  );
  return privateKey;
}

export const lockOf = (key: KeyObject): string => publicHalf(createPublicKey(key));
