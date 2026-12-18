import { createHash, createHmac, randomBytes } from "node:crypto";

/** A create key is the browser's one-time random value for a new reply: 32 to 128 URL-safe characters. */
export const CREATE_KEY_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function newSalt(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * The private edit token. It is derived from the browser's create key and a
 * random salt held by the server, so:
 * - it cannot be guessed without both (the salt alone is 256 random bits);
 * - a retried "create" request gets the same token back, not a second record;
 * - the database holds only the salt and SHA-256 hashes, never the token or the key.
 */
export function deriveEditToken(createKey: string, salt: string): string {
  return createHmac("sha256", Buffer.from(salt, "base64url")).update(createKey).digest("base64url");
}
