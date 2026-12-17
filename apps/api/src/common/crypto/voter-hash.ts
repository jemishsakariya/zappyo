/**
 * The anonymous voter of game ratings (decision BE-0022) is a random cookie. Only a keyed hash of it is
 * stored (`game_ratings.visitor_hash`), so the raw value never reaches the database and a copy of the table
 * cannot be matched to browsers without the key.
 */
import { createKeyedHasher } from './keyed-hash.js';

export type VoterHasher = (voterToken: string) => string;

/** @param hashKeyHex `HASH_KEY`. A separate key is derived from it for this one use. */
export function createVoterHasher(hashKeyHex: string): VoterHasher {
  return createKeyedHasher(hashKeyHex, 'zappyo-rating-voter');
}
