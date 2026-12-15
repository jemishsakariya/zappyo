'use client';

import type { PublicGameSummary } from '@zappyo/validation';
import { useEffect, useState } from 'react';

import { lookupGames } from '@/services/game-lookup.service';

/** Where the tiles of a device list are: still loading, failed, or ready to draw. */
export type GameTilesStatus = 'loading' | 'failed' | 'ready';

export type GameTiles = {
  status: GameTilesStatus;
  /** The public games among the slugs, in their order; games players cannot see are left out. */
  games: readonly PublicGameSummary[];
  /** Asks again after a failure. */
  retry: () => void;
};

/** Adds the tiles of one lookup to the ones already known. */
function withTiles(
  tiles: ReadonlyMap<string, PublicGameSummary>,
  games: readonly PublicGameSummary[],
): ReadonlyMap<string, PublicGameSummary> {
  const next = new Map(tiles);
  for (const game of games) {
    next.set(game.slug, game);
  }
  return next;
}

/**
 * The game tiles of a list kept on the device (favorites, recently played; FE-0005), from
 * `POST /v1/games/lookup`. Each game is asked for once: a list that loses a game needs no new call, and a
 * new game asks only for itself. `null` slugs (the device not read yet) is loading.
 */
export function useGameTiles(slugs: readonly string[] | null): GameTiles {
  const [tiles, setTiles] = useState<ReadonlyMap<string, PublicGameSummary>>(new Map());
  const [asked, setAsked] = useState<ReadonlySet<string>>(new Set());
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const missingKey = (slugs ?? []).filter((slug) => !asked.has(slug)).join(' ');

  useEffect(() => {
    if (missingKey === '') {
      return undefined;
    }
    const wanted = missingKey.split(' ');
    const controller = new AbortController();
    lookupGames(wanted, controller.signal).then(
      (games) => {
        setTiles((current) => withTiles(current, games));
        setAsked((current) => new Set([...current, ...wanted]));
        setFailed(false);
      },
      () => {
        if (!controller.signal.aborted) {
          setFailed(true);
        }
      },
    );
    return () => {
      controller.abort();
    };
  }, [missingKey, attempt]);

  const retry = (): void => {
    setFailed(false);
    setAttempt((current) => current + 1);
  };

  if (failed) {
    return { status: 'failed', games: [], retry };
  }
  if (slugs === null || missingKey !== '') {
    return { status: 'loading', games: [], retry };
  }
  const games = slugs.flatMap((slug) => {
    const game = tiles.get(slug);
    return game === undefined ? [] : [game];
  });
  return { status: 'ready', games, retry };
}
