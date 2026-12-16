/**
 * A new id in the project's id format: a UUID version 7 (a millisecond timestamp, then random bits), the
 * same kind Prisma makes for every `@default(uuid(7))` column. Used where the worker chooses an id itself
 * (a submission's preview build), because the API checks ids against `IdSchema`, which accepts only v7.
 */
import { randomBytes } from 'node:crypto';

const VERSION_7 = 0x70;
const VARIANT_RFC = 0x80;

export function newId(nowMs: number = Date.now()): string {
  const bytes = randomBytes(16);
  bytes.writeUIntBE(nowMs, 0, 6);
  bytes.writeUInt8((bytes.readUInt8(6) & 0x0f) | VERSION_7, 6);
  bytes.writeUInt8((bytes.readUInt8(8) & 0x3f) | VARIANT_RFC, 8);
  const hex = bytes.toString('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
}
