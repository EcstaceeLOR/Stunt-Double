import {
  createCipheriv,
  createDecipheriv,
  createPublicKey,
  diffieHellman,
  generateKeyPairSync,
  hkdfSync,
  type KeyObject,
} from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { open, rm } from "node:fs/promises";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

/**
 * Locks a backup so that only the owner can open it. Home knows one half of the key, which can lock
 * but not unlock, so whoever breaks into Home can’t read older backups either.
 *
 * The file is: a mark, a one-time public key, the contents (AES-256-GCM) and a 16-byte seal.
 */
const MARK = Buffer.from("STUNTDOUBLE-BACKUP-1\n");
const KEY_BYTES = 32;
const SEAL_BYTES = 16;
const HEAD_BYTES = MARK.length + KEY_BYTES;

/** The half of a key that may be known to anyone, short enough for a setting. */
export const publicHalf = (key: KeyObject): string => {
  const { x } = key.export({ format: "jwk" });
  if (!x) throw new Error("This is not a backup key");
  return x;
};
const fromHalf = (x: string): KeyObject =>
  createPublicKey({ key: { kty: "OKP", crv: "X25519", x }, format: "jwk" });

function secrets(mine: KeyObject, theirs: KeyObject, head: Buffer, owner: string) {
  const shared = diffieHellman({ privateKey: mine, publicKey: theirs });
  const both = Buffer.concat([head, Buffer.from(owner, "base64url")]);
  // The one-time key is new for every file, so the number that starts the cipher can come from it.
  const bytes = Buffer.from(hkdfSync("sha256", shared, both, "stunt-double backup", 44));
  return { key: bytes.subarray(0, 32), nonce: bytes.subarray(32) };
}

export async function seal(contents: Readable, to: string, owner: string): Promise<void> {
  const once = generateKeyPairSync("x25519");
  const head = Buffer.concat([MARK, Buffer.from(publicHalf(once.publicKey), "base64url")]);
  const { key, nonce } = secrets(once.privateKey, fromHalf(owner), head, owner);
  const cipher = createCipheriv("aes-256-gcm", key, nonce).setAAD(head);
  await pipeline(
    contents,
    cipher,
    async function* (locked: AsyncIterable<Buffer>) {
      yield head;
      yield* locked;
      yield cipher.getAuthTag();
    },
    createWriteStream(to, { mode: 0o600 }),
  );
}

/** Opens a backup. If a single bit of it changed, nothing is left behind and this throws. */
export async function unseal(from: string, to: string, key: KeyObject): Promise<void> {
  const file = await open(from);
  const head = Buffer.alloc(HEAD_BYTES);
  const mark = Buffer.alloc(SEAL_BYTES);
  let end: number;
  try {
    end = (await file.stat()).size - SEAL_BYTES;
    if (end > HEAD_BYTES) {
      await file.read(head, 0, HEAD_BYTES, 0);
      await file.read(mark, 0, SEAL_BYTES, end);
    }
  } finally {
    await file.close();
  }
  if (!head.subarray(0, MARK.length).equals(MARK)) throw new Error("This is not a backup");
  const once = fromHalf(head.subarray(MARK.length).toString("base64url"));
  const secret = secrets(key, once, head, publicHalf(createPublicKey(key)));
  const decipher = createDecipheriv("aes-256-gcm", secret.key, secret.nonce)
    .setAAD(head)
    .setAuthTag(mark);
  try {
    await pipeline(
      createReadStream(from, { start: HEAD_BYTES, end: end - 1 }),
      decipher,
      createWriteStream(to, { mode: 0o600 }),
    );
  } catch (cause) {
    await rm(to, { force: true });
    throw new Error("This key doesn’t open that backup, or the file is damaged", { cause });
  }
}
