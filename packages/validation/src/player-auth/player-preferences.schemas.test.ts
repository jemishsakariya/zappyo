import { describe, expect, it } from 'vitest';

import {
  DeletePlayerAccountBodySchema,
  UpdatePlayerAccountBodySchema,
} from './player-auth.schemas.js';
import { DEFAULT_PLAYER_PREFERENCES, playerPreferencesOf } from './player-preferences.schemas.js';

describe('player preferences', () => {
  it('reads stored preferences on top of the defaults, dark by default', () => {
    expect(DEFAULT_PLAYER_PREFERENCES).toEqual({ theme: 'dark' });
    expect(playerPreferencesOf({})).toEqual({ theme: 'dark' });
    expect(playerPreferencesOf({ theme: 'light' })).toEqual({ theme: 'light' });
  });

  it('reads anything unknown or no longer valid as the default', () => {
    for (const stored of [null, 'light', 7, [], { theme: 'pink' }, { theme: 1, fontSize: 3 }]) {
      expect(playerPreferencesOf(stored)).toEqual({ theme: 'dark' });
    }
    expect(playerPreferencesOf({ theme: 'light', fontSize: 3 })).toEqual({ theme: 'light' });
  });
});

describe('account bodies', () => {
  it('takes a name, some preferences, or both', () => {
    for (const body of [
      { displayName: 'Robin' },
      { preferences: { theme: 'light' } },
      { preferences: {} },
      { displayName: 'Robin', preferences: { theme: 'dark' } },
    ]) {
      expect(UpdatePlayerAccountBodySchema.safeParse(body).success).toBe(true);
    }
  });

  it('refuses an empty change, unknown fields and bad values', () => {
    for (const body of [
      {},
      { displayName: ' ' },
      { displayName: 'x'.repeat(51) },
      { preferences: { theme: 'pink' } },
      { preferences: { fontSize: 3 } },
      { email: 'new@example.com' },
    ]) {
      expect(UpdatePlayerAccountBodySchema.safeParse(body).success).toBe(false);
    }
  });

  it('needs the password to delete the account', () => {
    expect(DeletePlayerAccountBodySchema.safeParse({ password: 'secret words' }).success).toBe(
      true,
    );
    expect(DeletePlayerAccountBodySchema.safeParse({ password: '' }).success).toBe(false);
    expect(DeletePlayerAccountBodySchema.safeParse({}).success).toBe(false);
  });
});
