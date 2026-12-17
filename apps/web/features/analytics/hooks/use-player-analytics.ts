'use client';

import { useEffect, useState } from 'react';

import { flushAnalytics, trackEvent } from '../lib/analytics';
import {
  createPlayerAnalytics,
  type AnalyticsGame,
  type PlayerAnalytics,
} from '../lib/player-analytics';

/** No game id (an answer cached before the API gave one): the player sends nothing. */
const NO_EVENTS: PlayerAnalytics['events'] = {};

/**
 * The analytics of the game page's player (P7-FE-03): `game_player_load` when it appears, the player's
 * event props for the rest, and the session of a tab closed while the game plays, sent at once with the
 * beacon. `game` is read once, like the player itself (a new game gets a new React `key`).
 */
export function usePlayerAnalytics(game: AnalyticsGame | null): PlayerAnalytics['events'] {
  const [analytics] = useState(() =>
    game === null ? null : createPlayerAnalytics(game, trackEvent),
  );

  useEffect(() => {
    if (analytics === null) {
      return undefined;
    }
    analytics.playerShown();
    const onPageHide = (): void => {
      analytics.pageLeft();
      flushAnalytics();
    };
    const onPageShow = (event: PageTransitionEvent): void => {
      if (event.persisted) {
        analytics.pageShown();
      }
    };
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [analytics]);

  return analytics?.events ?? NO_EVENTS;
}
