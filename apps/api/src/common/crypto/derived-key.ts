/**
 * A separate secret for one use, derived from `ENCRYPTION_KEY` (kyp/backend/security.md section 5): one key
 * to manage, while a value made for one purpose can never be checked with the key of another. Preview
 * tokens use it, so rotating `ENCRYPTION_KEY` ends the open previews (decision 0031 section 3). The stored
 * hashes (IP addresses, anonymous voters) use `HASH_KEY` instead (keyed-hash.ts).
 */
import { createHmac } from 'node:crypto';

/**
 * @param keyHex The current `ENCRYPTION_KEY` (hex).
 * @param label What the secret is for, for example `zappyo-build-preview-token`. Never reuse a label.
 * @returns 32 bytes as 64 hex characters.
 */
export function deriveSecret(keyHex: string, label: string): string {
  return createHmac('sha256', Buffer.from(keyHex, 'hex')).update(label).digest('hex');
}
