/**
 * Random tokens and their hashes. Sessions, CSRF, reset, invite and recovery tokens are given to the user
 * once and only their SHA-256 hash is stored (kyp/backend/security.md section 3).
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/** A random token, URL-safe. 32 bytes give 256 bits: impossible to guess. */
export function generateToken(byteLength = 32): string {
  return randomBytes(byteLength).toString('base64url');
}

/** Random lowercase hex, for ids that must not be guessable (for example request ids). */
export function randomHex(byteLength: number): string {
  return randomBytes(byteLength).toString('hex');
}

/** SHA-256 of a value as 64 hex characters. Used to store tokens and to keep raw values out of keys. */
export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** Compare two strings in time that does not depend on where they differ. */
export function safeEqual(left: string, right: string): boolean {
  const leftBytes = Buffer.from(left);
  const rightBytes = Buffer.from(right);
  return leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes);
}
