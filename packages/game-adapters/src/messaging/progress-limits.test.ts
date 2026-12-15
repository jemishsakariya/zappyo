/**
 * The API's saved-progress limit (decision BE-0023) and the Game SDK's must stay equal: a save the SDK
 * accepts should never be refused by the API for its size under the default setting, and the reverse.
 */
import { MAX_PROGRESS_BYTES } from '@zappyo/game-sdk';
import { PROGRESS_MAX_BYTES, SETTINGS_DEFAULTS } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

describe('saved progress limits', () => {
  it('match between the Game SDK and the API', () => {
    expect(PROGRESS_MAX_BYTES).toBe(MAX_PROGRESS_BYTES);
    expect(SETTINGS_DEFAULTS.player.progressMaxBytes).toBe(MAX_PROGRESS_BYTES);
  });
});
