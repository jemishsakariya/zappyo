'use client';

import type { JSX } from 'react';

import { useKnownSession } from '@/features/account';
import { recordPlay } from '@/features/recently-played';
import { loadProgress, saveProgress } from '@/services/player-library.service';

import { LazyPlayerFrame } from './lazy-player-frame';
import type { PlayerFrameProps } from './player-frame';

export type GamePagePlayerProps = Omit<
  PlayerFrameProps,
  'onReady' | 'onProgressSave' | 'onProgressLoad'
> & {
  /** The game's public slug: the name the recently played list and saved progress use. */
  slug: string;
};

/**
 * The player of the game page. A game joins the visitor's recently played games when it reaches its ready
 * screen, not when its page opens (P3-FE-11): a visitor who only looks at a page has not played it. A
 * logged-in player with a confirmed email keeps the game's saved progress in the account (P3-FE-16,
 * BE-0023); for everyone else the player refuses saves and loads nothing, as the SDK expects.
 */
export function GamePagePlayer({ slug, ...frame }: GamePagePlayerProps): JSX.Element {
  const session = useKnownSession();
  const canSave = session.status === 'player' && session.player.isEmailVerified;
  const progress = canSave
    ? {
        onProgressSave: async (data: unknown): Promise<boolean> => {
          await saveProgress(slug, data);
          return true;
        },
        onProgressLoad: async () => (await loadProgress(slug)).data,
      }
    : {};
  return (
    <LazyPlayerFrame
      {...frame}
      {...progress}
      onReady={() => {
        recordPlay(slug);
      }}
    />
  );
}
