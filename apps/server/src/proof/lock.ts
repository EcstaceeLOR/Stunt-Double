import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const NONCE_BYTES = 12;
const SEAL_BYTES = 16;

export const newKey = (): Buffer => randomBytes(32);

/** Locks a file (AES-256-GCM). `name` has to be the same again, so files can’t be swapped. */
export function lock(content: Uint8Array, key: Uint8Array, name: string): Buffer {
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, nonce).setAAD(Buffer.from(name));
  return Buffer.concat([nonce, cipher.update(content), cipher.final(), cipher.getAuthTag()]);
}

/** Throws if it is not exactly what was locked. */
export function unlock(locked: Uint8Array, key: Uint8Array, name: string): Buffer {
  const end = locked.length - SEAL_BYTES;
  if (end < NONCE_BYTES) throw new Error("This is not a locked file");
  const decipher = createDecipheriv("aes-256-gcm", key, locked.subarray(0, NONCE_BYTES), {
    authTagLength: SEAL_BYTES,
  })
    .setAAD(Buffer.from(name))
    .setAuthTag(locked.subarray(end));
  return Buffer.concat([decipher.update(locked.subarray(NONCE_BYTES, end)), decipher.final()]);
}
