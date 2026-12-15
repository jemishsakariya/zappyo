'use client';

import type { JSX } from 'react';

import { recordPlay } from '@/features/recently-played';

import { LazyPlayerFrame } from './lazy-player-frame';
import type { PlayerFrameProps } from './player-frame';

export type GamePagePlayerProps = Omit<PlayerFrameProps, 'onReady'> & {
  /** The game's public slug: the name the recently played list keeps. */
  slug: string;
};

/**
 * The player of the game page. A game joins the visitor's recently played games when it reaches its ready
 * screen, not when its page opens (P3-FE-11): a visitor who only looks at a page has not played it.
 */
export function GamePagePlayer({ slug, ...frame }: GamePagePlayerProps): JSX.Element {
  return (
    <LazyPlayerFrame
      {...frame}
      onReady={() => {
        recordPlay(slug);
      }}
    />
  );
}
