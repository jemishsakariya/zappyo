import { describe, expect, it } from 'vitest';

import {
  addPlay,
  mergePlays,
  parsePlays,
  playsFromEntries,
  readPlaysText,
  RECENTLY_PLAYED_MAX,
  RECENTLY_PLAYED_STORAGE_KEY,
  storePlays,
  type Play,
} from './recently-played-storage';

const MONDAY = new Date('2026-12-14T10:00:00.000Z');
const TUESDAY = new Date('2026-12-15T10:00:00.000Z');

function playsOf(count: number): Play[] {
  return Array.from({ length: count }, (_, index) => ({
    slug: `game-${String(index)}`,
    playedAt: MONDAY.toISOString(),
  }));
}

describe('recently played storage', () => {
  it('uses one versioned key and keeps the 50 games the account keeps', () => {
    expect(RECENTLY_PLAYED_STORAGE_KEY).toBe('zappyo:recently-played:v1');
    expect(RECENTLY_PLAYED_MAX).toBe(50);
  });

  it('puts a new play first, with its time', () => {
    const plays = addPlay(addPlay([], 'car-race', MONDAY), 'block-drop', TUESDAY);
    expect(plays).toEqual([
      { slug: 'block-drop', playedAt: '2026-12-15T10:00:00.000Z' },
      { slug: 'car-race', playedAt: '2026-12-14T10:00:00.000Z' },
    ]);
  });

  it('keeps each game once: playing it again moves it to the front with the new time', () => {
    const plays = addPlay(
      addPlay(addPlay([], 'car-race', MONDAY), 'block-drop', MONDAY),
      'car-race',
      TUESDAY,
    );
    expect(plays).toEqual([
      { slug: 'car-race', playedAt: '2026-12-15T10:00:00.000Z' },
      { slug: 'block-drop', playedAt: '2026-12-14T10:00:00.000Z' },
    ]);
  });

  it('drops the oldest game past the limit', () => {
    const plays = addPlay(playsOf(RECENTLY_PLAYED_MAX), 'new-game', TUESDAY);
    expect(plays).toHaveLength(RECENTLY_PLAYED_MAX);
    expect(plays[0]?.slug).toBe('new-game');
    expect(plays.at(-1)?.slug).toBe('game-48');
  });

  it('leaves the list unchanged for a value that is not a slug', () => {
    const plays = playsOf(2);
    expect(addPlay(plays, 'Not A Slug', TUESDAY)).toBe(plays);
  });

  it('reads broken storage as no plays, and keeps only the valid entries of a list', () => {
    expect(parsePlays(null)).toEqual([]);
    expect(parsePlays('not json')).toEqual([]);
    expect(parsePlays('{"slug":"car-race"}')).toEqual([]);
    const stored = JSON.stringify([
      { slug: 'car-race', playedAt: '2026-12-15T10:00:00.000Z' },
      { slug: 'Bad Slug', playedAt: '2026-12-15T10:00:00.000Z' },
      { slug: 'block-drop', playedAt: 'yesterday' },
      'old-format',
      { slug: 'car-race', playedAt: '2026-12-01T10:00:00.000Z' },
      { slug: 'star-hop', playedAt: '2026-12-14T10:00:00.000Z' },
    ]);
    expect(parsePlays(stored)).toEqual([
      { slug: 'car-race', playedAt: '2026-12-15T10:00:00.000Z' },
      { slug: 'star-hop', playedAt: '2026-12-14T10:00:00.000Z' },
    ]);
    expect(parsePlays(JSON.stringify(playsOf(RECENTLY_PLAYED_MAX + 5)))).toHaveLength(
      RECENTLY_PLAYED_MAX,
    );
  });

  it('survives blocked storage', () => {
    const blocked = {
      getItem: (): string => {
        throw new Error('blocked');
      },
      setItem: (): void => {
        throw new Error('blocked');
      },
    };
    expect(readPlaysText(blocked)).toBeNull();
    expect(storePlays(blocked, playsOf(1))).toBe(false);
  });

  it('reads back what it stored', () => {
    const saved = new Map<string, string>();
    const storage = {
      getItem: (key: string): string | null => saved.get(key) ?? null,
      setItem: (key: string, value: string): void => {
        saved.set(key, value);
      },
    };
    const plays = addPlay(playsOf(3), 'car-race', TUESDAY);
    expect(storePlays(storage, plays)).toBe(true);
    expect(parsePlays(readPlaysText(storage))).toEqual(plays);
  });

  it('merges two lists: every game once with its latest time, newest first, up to the limit', () => {
    const device = [
      { slug: 'b-game', playedAt: '2026-12-10T10:00:00.000Z' },
      { slug: 'c-game', playedAt: '2026-12-01T10:00:00.000Z' },
    ];
    const account = [
      { slug: 'a-game', playedAt: '2026-12-12T10:00:00.000Z' },
      { slug: 'b-game', playedAt: '2026-12-05T10:00:00.000Z' },
    ];
    expect(mergePlays(account, device)).toEqual([
      { slug: 'a-game', playedAt: '2026-12-12T10:00:00.000Z' },
      { slug: 'b-game', playedAt: '2026-12-10T10:00:00.000Z' },
      { slug: 'c-game', playedAt: '2026-12-01T10:00:00.000Z' },
    ]);

    const many = Array.from({ length: 60 }, (_, index) => ({
      slug: `game-${String(index)}`,
      playedAt: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
    }));
    const merged = mergePlays(many, []);
    expect(merged).toHaveLength(RECENTLY_PLAYED_MAX);
    expect(merged[0]?.slug).toBe('game-59');
  });

  it('reads the plays of the account’s list', () => {
    expect(
      playsFromEntries([
        { game: { slug: 'a-game' }, playedAt: '2026-12-12T10:00:00.000Z' },
        { game: { slug: 'b-game' }, playedAt: '2026-12-13T10:00:00.000Z' },
      ]),
    ).toEqual([
      { slug: 'b-game', playedAt: '2026-12-13T10:00:00.000Z' },
      { slug: 'a-game', playedAt: '2026-12-12T10:00:00.000Z' },
    ]);
  });
});
