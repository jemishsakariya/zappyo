import { describe, expect, it } from 'vitest';

import { PublicGameSummarySchema } from '../games/public-game.schemas.js';
import { PlayerSettingsSchema, SETTINGS_DEFAULTS } from '../settings/settings.schemas.js';
import { GameRatingSchema, ratingSummaryOf, SetRatingBodySchema } from './ratings.schemas.js';

describe('the rating contracts (decision BE-0022)', () => {
  it('takes a like or a dislike and nothing else', () => {
    expect(SetRatingBodySchema.parse({ value: 1 })).toEqual({ value: 1 });
    expect(SetRatingBodySchema.parse({ value: -1 })).toEqual({ value: -1 });
    for (const value of [0, 2, '1', null]) {
      expect(SetRatingBodySchema.safeParse({ value }).success).toBe(false);
    }
    expect(SetRatingBodySchema.safeParse({ value: 1, voter: 'x' }).success).toBe(false);
  });

  it('shows a summary only from the minimum number of votes, and never for no votes', () => {
    expect(ratingSummaryOf(7, 2, 10)).toBeNull();
    expect(ratingSummaryOf(8, 2, 10)).toEqual({ likes: 8, dislikes: 2, likePercent: 80 });
    expect(ratingSummaryOf(2, 1, 0)).toEqual({ likes: 2, dislikes: 1, likePercent: 67 });
    expect(ratingSummaryOf(0, 0, 0)).toBeNull();
    expect(ratingSummaryOf(0, 3, 1)).toEqual({ likes: 0, dislikes: 3, likePercent: 0 });
  });

  it('answers the voter’s own vote with the summary', () => {
    expect(GameRatingSchema.parse({ myVote: null, summary: null })).toEqual({
      myVote: null,
      summary: null,
    });
    expect(GameRatingSchema.safeParse({ myVote: 0, summary: null }).success).toBe(false);
  });

  it('reads a tile cached before ratings existed as having no rating', () => {
    const tile = {
      slug: 'car-racing',
      title: 'Car Racing',
      shortDescription: '',
      iconUrl: null,
      thumbnailUrl: null,
      primaryCategory: null,
      badge: null,
      playsCount: 0,
      supportedDevices: ['DESKTOP'],
      publishedAt: '2026-12-01T10:00:00.000Z',
    };
    expect(PublicGameSummarySchema.parse(tile).rating).toBeNull();
  });

  it('keeps the minimum in the player settings group, ten votes by default', () => {
    expect(SETTINGS_DEFAULTS.player).toEqual({ ratingMinimumVotes: 10 });
    expect(PlayerSettingsSchema.safeParse({ ratingMinimumVotes: -1 }).success).toBe(false);
    expect(PlayerSettingsSchema.safeParse({ ratingMinimumVotes: 1.5 }).success).toBe(false);
  });
});
