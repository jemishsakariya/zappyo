/**
 * Client IP addresses are stored only as a keyed hash (kyp/backend/security.md section 7): enough to see
 * that two entries came from the same address, but a plain SHA-256 of an IPv4 address can be reversed by
 * trying all four billion, a keyed one cannot without the key.
 */
import { createHmac } from 'node:crypto';

export type IpHasher = (ip: string) => string;

/** @param keyHex The current `ENCRYPTION_KEY`. A separate key is derived from it for this one use. */
export function createIpHasher(keyHex: string): IpHasher {
  const key = createHmac('sha256', Buffer.from(keyHex, 'hex')).update('zappyo-ip-hash').digest();
  return (ip) => createHmac('sha256', key).update(ip).digest('hex');
}
