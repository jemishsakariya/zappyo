// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import {
  createGameIsolationSource,
  GAME_ISOLATION_MAX_AGE_MS,
  gamePageSlugOf,
  ISOLATED_PAGE_HEADERS,
  needsIsolatedPage,
} from './cross-origin-isolation';

describe('the isolated page headers', () => {
  it('are COOP same-origin and COEP require-corp, the value every engine knows', () => {
    expect(ISOLATED_PAGE_HEADERS).toEqual({
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    });
  });
});

describe('gamePageSlugOf', () => {
  it('reads the slug of a game page', () => {
    expect(gamePageSlugOf('/games/threaded-racer')).toBe('threaded-racer');
  });

  it.each([
    '/',
    '/games',
    '/games/',
    '/games/threaded-racer/',
    '/games/threaded-racer/more',
    '/category/racing',
    '/threaded-racer',
    '/games/Not%20A%20Slug',
    '/games/%E0%A4%A',
  ])('finds no game page in %s', (path) => {
    expect(gamePageSlugOf(path)).toBeNull();
  });
});

describe('needsIsolatedPage', () => {
  it('is true only for a hosted game with the switch on', () => {
    expect(
      needsIsolatedPage({ integrationMethod: 'ZIP_UPLOAD', isCrossOriginIsolated: true }),
    ).toBe(true);
    expect(
      needsIsolatedPage({ integrationMethod: 'FOLDER_UPLOAD', isCrossOriginIsolated: true }),
    ).toBe(true);
    expect(needsIsolatedPage({ integrationMethod: 'CUSTOM', isCrossOriginIsolated: true })).toBe(
      true,
    );
    expect(
      needsIsolatedPage({ integrationMethod: 'ZIP_UPLOAD', isCrossOriginIsolated: false }),
    ).toBe(false);
  });

  it('is false for an external game, whose site could not be framed on an isolated page', () => {
    expect(
      needsIsolatedPage({ integrationMethod: 'EXTERNAL_URL', isCrossOriginIsolated: true }),
    ).toBe(false);
  });
});

describe('createGameIsolationSource', () => {
  function clock(): { now: () => number; advance: (ms: number) => void } {
    let time = 1_000;
    return {
      now: () => time,
      advance: (ms) => {
        time += ms;
      },
    };
  }

  it('asks once per game while the answer is fresh, and again after 30 seconds', async () => {
    const time = clock();
    const load = vi.fn((slug: string) => Promise.resolve(slug === 'threaded'));
    const source = createGameIsolationSource({ load, now: time.now });

    expect(await source.isIsolated('threaded')).toBe(true);
    expect(await source.isIsolated('plain')).toBe(false);
    expect(await source.isIsolated('threaded')).toBe(true);
    expect(load).toHaveBeenCalledTimes(2);

    time.advance(GAME_ISOLATION_MAX_AGE_MS - 1);
    await source.isIsolated('threaded');
    expect(load).toHaveBeenCalledTimes(2);
    time.advance(1);
    await source.isIsolated('threaded');
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('sends one request for a game asked about by several pages at once', async () => {
    let answer: (value: boolean) => void = () => undefined;
    const load = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          answer = resolve;
        }),
    );
    const source = createGameIsolationSource({ load });
    const first = source.isIsolated('threaded');
    const second = source.isIsolated('threaded');
    answer(true);

    expect(await Promise.all([first, second])).toEqual([true, true]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('answers not isolated while the API was never read, and keeps the last answer when it fails', async () => {
    const time = clock();
    const load = vi.fn<(slug: string) => Promise<boolean>>();
    const source = createGameIsolationSource({ load, now: time.now, maxAgeMs: 10 });

    load.mockRejectedValueOnce(new Error('API down'));
    expect(await source.isIsolated('threaded')).toBe(false);

    time.advance(10);
    load.mockResolvedValueOnce(true);
    expect(await source.isIsolated('threaded')).toBe(true);

    time.advance(10);
    load.mockRejectedValueOnce(new Error('API down'));
    expect(await source.isIsolated('threaded')).toBe(true);
  });

  it('remembers at most maxGames games, forgetting the one read longest ago', async () => {
    const load = vi.fn(() => Promise.resolve(true));
    const source = createGameIsolationSource({ load, maxGames: 2 });

    await source.isIsolated('first');
    await source.isIsolated('second');
    await source.isIsolated('third');
    expect(load).toHaveBeenCalledTimes(3);

    await source.isIsolated('third');
    await source.isIsolated('second');
    expect(load).toHaveBeenCalledTimes(3);
    await source.isIsolated('first');
    expect(load).toHaveBeenCalledTimes(4);
  });
});
