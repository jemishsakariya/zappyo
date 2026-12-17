/**
 * Client IP addresses are stored only as a keyed hash (kyp/backend/security.md section 7): enough to see
 * that two entries came from the same address, but a plain SHA-256 of an IPv4 address can be reversed by
 * trying all four billion, a keyed one cannot without the key.
 */
import { createKeyedHasher } from './keyed-hash.js';

export type IpHasher = (ip: string) => string;

/** @param hashKeyHex `HASH_KEY`. A separate key is derived from it for this one use. */
export function createIpHasher(hashKeyHex: string): IpHasher {
  return createKeyedHasher(hashKeyHex, 'zappyo-ip-hash');
}
