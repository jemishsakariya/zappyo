import { describe, expect, it } from 'vitest';

import {
  FAVORITES_SYNC_MAX,
  FavoritesSyncBodySchema,
  RECENTLY_PLAYED_LIMIT,
  RecentlyPlayedSyncBodySchema,
} from './player-library.schemas.js';

describe('player library contracts', () => {
  it('takes slugs for a favorites sync, up to the limit', () => {
    expect(FavoritesSyncBodySchema.safeParse({ slugs: ['car-racing'] }).success).toBe(true);
    expect(FavoritesSyncBodySchema.safeParse({ slugs: ['Not A Slug'] }).success).toBe(false);
    const tooMany = Array.from(
      { length: FAVORITES_SYNC_MAX + 1 },
      (_, index) => `g-${String(index)}`,
    );
    expect(FavoritesSyncBodySchema.safeParse({ slugs: tooMany }).success).toBe(false);
  });

  it('takes one to 50 plays with a time each', () => {
    const play = { slug: 'car-racing', playedAt: '2026-12-15T10:00:00.000Z' };
    expect(RecentlyPlayedSyncBodySchema.safeParse({ plays: [play] }).success).toBe(true);
    expect(RecentlyPlayedSyncBodySchema.safeParse({ plays: [] }).success).toBe(false);
    expect(
      RecentlyPlayedSyncBodySchema.safeParse({ plays: [{ ...play, playedAt: 'yesterday' }] })
        .success,
    ).toBe(false);
    expect(
      RecentlyPlayedSyncBodySchema.safeParse({
        plays: Array.from({ length: RECENTLY_PLAYED_LIMIT + 1 }, () => play),
      }).success,
    ).toBe(false);
  });
});
