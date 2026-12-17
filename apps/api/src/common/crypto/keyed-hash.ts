/**
 * Keyed hashes made with `HASH_KEY` (decision 0031 section 3): the IP hashes, the anonymous voters' hashes
 * and the rate-limit subjects. `HASH_KEY` is never rotated, so a stored hash keeps matching for the life of
 * the site, and rotating `ENCRYPTION_KEY` does not touch these values. Each use gets its own key, derived
 * from `HASH_KEY` and a label, so a hash made for one purpose can never be compared with another's.
 */
import { createHmac } from 'node:crypto';

/** Hashes one value to 64 hex characters. */
export type KeyedHasher = (value: string) => string;

/**
 * @param hashKeyHex `HASH_KEY` (64 hex characters).
 * @param label What the hash is for, for example `zappyo-ip-hash`. Never reuse a label: changing one
 *   changes every stored hash of that kind.
 */
export function createKeyedHasher(hashKeyHex: string, label: string): KeyedHasher {
  const key = createHmac('sha256', Buffer.from(hashKeyHex, 'hex')).update(label).digest();
  return (value) => createHmac('sha256', key).update(value).digest('hex');
}
