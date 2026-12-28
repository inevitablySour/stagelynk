import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Message bodies are encrypted before they're stored, with AES-256-GCM and a key that
 * lives only in the server environment (MESSAGE_ENCRYPTION_KEY, 32 random bytes,
 * base64). Anyone reading the database, a backup or a log of rows sees ciphertext.
 *
 * Each ciphertext is bound to its conversation (as GCM associated data), so a stored
 * message can't be copied into another conversation and still decrypt. GCM also
 * detects tampering: an altered row fails to decrypt instead of showing changed text.
 *
 * Stored format: enc:v1:<iv>:<tag>:<ciphertext>, each part base64url.
 */

const PREFIX = "enc:v1:";

function key(): Buffer {
  const raw = process.env.MESSAGE_ENCRYPTION_KEY;
  if (!raw) throw new Error("MESSAGE_ENCRYPTION_KEY is not configured");
  const k = Buffer.from(raw, "base64");
  if (k.length !== 32) throw new Error("MESSAGE_ENCRYPTION_KEY must be 32 bytes, base64-encoded");
  return k;
}

export function isEncrypted(stored: string): boolean {
  return stored.startsWith(PREFIX);
}

export function encryptMessage(plain: string, conversationId: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(conversationId, "utf8"));
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `${PREFIX}${iv.toString("base64url")}:${cipher.getAuthTag().toString("base64url")}:${ct.toString("base64url")}`;
}

/** Shown in place of a message that fails its integrity check. */
export const UNREADABLE = "[This message couldn't be read]";

export function decryptMessage(stored: string, conversationId: string): string {
  // Rows written before encryption was switched on are plain text until the backfill script has run.
  if (!isEncrypted(stored)) return stored;
  try {
    const [iv, tag, ct] = stored.slice(PREFIX.length).split(":");
    const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
    decipher.setAAD(Buffer.from(conversationId, "utf8"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(ct, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return UNREADABLE;
  }
}
