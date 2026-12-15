/**
 * The anonymous voter of game ratings (decision BE-0022) is a random cookie. Only a keyed hash of it is
 * stored (`game_ratings.visitor_hash`), so the raw value never reaches the database and a copy of the table
 * cannot be matched to browsers without the key.
 */
import { createHmac } from 'node:crypto';

import { deriveSecret } from './derived-key.js';

export type VoterHasher = (voterToken: string) => string;

/** @param keyHex The current `ENCRYPTION_KEY`. A separate key is derived from it for this one use. */
export function createVoterHasher(keyHex: string): VoterHasher {
  const key = Buffer.from(deriveSecret(keyHex, 'zappyo-rating-voter'), 'hex');
  return (voterToken) => createHmac('sha256', key).update(voterToken).digest('hex');
}
