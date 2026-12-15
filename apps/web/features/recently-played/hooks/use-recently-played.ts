'use client';

import { useSyncExternalStore } from 'react';

import {
  playsServerSnapshot,
  playsSnapshot,
  recordPlay,
  subscribeToPlays,
} from '../lib/recently-played-store';
import type { Play } from '../lib/recently-played-storage';

export type RecentlyPlayed = {
  /** The games played on this device, newest first; `null` until the page has read the device. */
  plays: readonly Play[] | null;
  /** The same games by slug. */
  slugs: readonly string[] | null;
  /** Records a play of the game now. */
  record: (slug: string) => void;
};

/** The visitor's recently played games. Every component uses this hook, so none knows where the list lives (FE-0005). */
export function useRecentlyPlayed(): RecentlyPlayed {
  const plays = useSyncExternalStore(subscribeToPlays, playsSnapshot, playsServerSnapshot);
  return {
    plays,
    slugs: plays === null ? null : plays.map((play) => play.slug),
    record: recordPlay,
  };
}
