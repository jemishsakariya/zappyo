/**
 * Contracts of saved progress, `/v1/me/progress/{slug}` (kyp/backend/api-design.md, player-library; decision
 * BE-0023): one save per player per game, for games with the SDK's `PROGRESS` capability. The game's own
 * value is any JSON; the player passes it through as the SDK sent it.
 */
import { z } from 'zod';

/**
 * The largest save there can be, in bytes of its JSON text. Equal to the Game SDK's `MAX_PROGRESS_BYTES`
 * (a test in @zappyo/game-adapters keeps them equal); the `player` setting `progressMaxBytes` may only lower it.
 */
export const PROGRESS_MAX_BYTES = 16 * 1024;
/** The smallest limit the setting may choose. */
export const PROGRESS_MIN_LIMIT_BYTES = 1024;

/** `PUT /v1/me/progress/{slug}`: the game's saved value; `null` clears the save. */
export const SaveProgressBodySchema = z.strictObject({ data: z.json() });

/** A save: the value and when it was saved, or both `null` when the player has none for this game. */
export const SavedProgressSchema = z.object({
  data: z.json().nullable(),
  savedAt: z.iso.datetime().nullable(),
});

/** The size of a value as the API counts it: the bytes of its JSON text. */
export function progressSizeOf(value: unknown): number {
  // JSON.stringify writes lone surrogates as escapes, so every code point here is a whole one.
  let bytes = 0;
  for (const character of JSON.stringify(value) ?? '') {
    bytes += utf8LengthOf(character.codePointAt(0) ?? 0);
  }
  return bytes;
}

/** The bytes UTF-8 uses for one code point (this package runs without `TextEncoder` types). */
function utf8LengthOf(codePoint: number): number {
  if (codePoint < 0x80) {
    return 1;
  }
  if (codePoint < 0x800) {
    return 2;
  }
  return codePoint < 0x10000 ? 3 : 4;
}

export type SaveProgressBody = z.infer<typeof SaveProgressBodySchema>;
export type SavedProgress = z.infer<typeof SavedProgressSchema>;
