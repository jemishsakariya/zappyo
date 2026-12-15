import { describe, expect, it } from 'vitest';

import { PlayerSettingsSchema, SETTINGS_DEFAULTS } from '../settings/settings.schemas.js';
import {
  PROGRESS_MAX_BYTES,
  progressSizeOf,
  SavedProgressSchema,
  SaveProgressBodySchema,
} from './progress.schemas.js';

describe('saved progress contracts', () => {
  it('takes any JSON value as the save, and null to clear it', () => {
    for (const data of [{ level: 3, items: ['sword', null] }, [1, 2], 'text', 7, true, null]) {
      expect(SaveProgressBodySchema.safeParse({ data }).success).toBe(true);
    }
  });

  it('refuses a body without the value or with extra fields', () => {
    expect(SaveProgressBodySchema.safeParse({}).success).toBe(false);
    expect(SaveProgressBodySchema.safeParse({ data: 1, slot: 2 }).success).toBe(false);
  });

  it('answers no save as two nulls', () => {
    expect(SavedProgressSchema.parse({ data: null, savedAt: null })).toEqual({
      data: null,
      savedAt: null,
    });
  });

  it('counts the size as the UTF-8 bytes of the JSON text', () => {
    expect(progressSizeOf({ a: 1 })).toBe(7);
    // "é" is two bytes in UTF-8.
    expect(progressSizeOf('é')).toBe(4);
    expect(progressSizeOf('€😀')).toBe(2 + 3 + 4);
  });

  it('keeps the setting between 1 KB and the SDK limit, the SDK limit by default', () => {
    expect(SETTINGS_DEFAULTS.player.progressMaxBytes).toBe(PROGRESS_MAX_BYTES);
    const valid = { ratingMinimumVotes: 10, progressMaxBytes: 2048 };
    expect(PlayerSettingsSchema.safeParse(valid).success).toBe(true);
    for (const progressMaxBytes of [1023, PROGRESS_MAX_BYTES + 1, 2048.5]) {
      expect(PlayerSettingsSchema.safeParse({ ...valid, progressMaxBytes }).success).toBe(false);
    }
  });
});
