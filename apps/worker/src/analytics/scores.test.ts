import { describe, expect, it } from 'vitest';

import { scoreGames } from './compute-trending.job.js';
import { addDays } from './event-partitions.js';
import {
  dayPointsOf,
  popularityScoreOf,
  topIdsOf,
  trendingScoreOf,
  type GameDay,
  type ScoreSettings,
} from './scores.js';

const SETTINGS: ScoreSettings = {
  trendingWindowDays: 7,
  trendingHalfLifeDays: 2,
  popularWindowDays: 30,
  minimumVisitors: 5,
};

function day(daysAgo: number, change: Partial<GameDay> = {}): GameDay {
  return {
    daysAgo,
    uniqueVisitors: 0,
    loadedVisitors: 0,
    favoritesAdded: 0,
    likes: 0,
    dislikes: 0,
    ...change,
  };
}

describe('dayPointsOf', () => {
  it('adds visitors, 3 per favorite and 2 per like, and takes 1 per dislike', () => {
    const points = dayPointsOf(
      day(0, { uniqueVisitors: 10, favoritesAdded: 2, likes: 3, dislikes: 4 }),
    );
    expect(points).toBe(10 + 6 + 6 - 4);
  });
});

describe('trendingScoreOf', () => {
  it('halves a day’s points every half-life', () => {
    const days = [
      day(0, { uniqueVisitors: 8 }),
      day(2, { uniqueVisitors: 8 }),
      day(4, { uniqueVisitors: 8 }),
    ];
    expect(trendingScoreOf(days, SETTINGS)).toBe(8 + 4 + 2);
  });

  it('looks only at the last W days', () => {
    const days = [day(0, { uniqueVisitors: 10 }), day(7, { uniqueVisitors: 1_000 })];
    expect(trendingScoreOf(days, SETTINGS)).toBe(10);
  });

  it('gives nothing below the minimum visitors in the window', () => {
    expect(trendingScoreOf([day(0, { uniqueVisitors: 4, likes: 50 })], SETTINGS)).toBe(0);
    expect(trendingScoreOf([day(0, { uniqueVisitors: 5 })], SETTINGS)).toBe(5);
    expect(trendingScoreOf([], { ...SETTINGS, minimumVisitors: 0 })).toBe(0);
  });

  it('never goes below zero, however many dislikes', () => {
    expect(trendingScoreOf([day(0, { uniqueVisitors: 5, dislikes: 100 })], SETTINGS)).toBe(0);
  });
});

describe('popularityScoreOf', () => {
  it('sums the visitors with a successful load over the last P days', () => {
    const days = [
      day(0, { loadedVisitors: 3, uniqueVisitors: 50 }),
      day(29, { loadedVisitors: 4 }),
      day(30, { loadedVisitors: 100 }),
    ];
    expect(popularityScoreOf(days, SETTINGS)).toBe(7);
  });
});

describe('topIdsOf', () => {
  it('takes the best scores above zero, keeping the given order on ties', () => {
    const scores = new Map([
      ['a', 1],
      ['b', 5],
      ['c', 5],
      ['d', 0],
    ]);
    expect([...topIdsOf(scores, 2)]).toEqual(['b', 'c']);
    expect([...topIdsOf(scores, 10)]).toEqual(['b', 'c', 'a']);
    expect(topIdsOf(scores, 0).size).toBe(0);
  });
});

describe('scoreGames', () => {
  it('gives HOT to the top trending games and TOP to the top popular ones', () => {
    const days = new Map([
      ['trending', [day(0, { uniqueVisitors: 30, loadedVisitors: 2 })]],
      ['popular', [day(10, { uniqueVisitors: 90, loadedVisitors: 80 })]],
      ['quiet', [day(0, { uniqueVisitors: 1, loadedVisitors: 1 })]],
    ]);
    const scores = scoreGames(['trending', 'popular', 'quiet', 'unplayed'], days, {
      ...SETTINGS,
      hotBadgeTopCount: 1,
      topBadgeTopCount: 1,
    });
    const none = { trendingScore: 0, hasHotBadge: false, hasTopBadge: false };
    expect(scores).toEqual([
      { id: 'trending', ...none, trendingScore: 30, popularityScore: 2, hasHotBadge: true },
      { id: 'popular', ...none, popularityScore: 80, hasTopBadge: true },
      { id: 'quiet', ...none, popularityScore: 1 },
      { id: 'unplayed', ...none, popularityScore: 0 },
    ]);
  });
});

describe('addDays', () => {
  it('moves across month and year ends in UTC', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});
