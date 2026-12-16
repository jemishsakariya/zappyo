'use client';

/**
 * The whole player in one element, for a page without its own action bar (the admin preview). The website
 * uses `useGamePlayer` and `GamePlayerStage` directly, so its action bar can call Restart and Fullscreen.
 */
import type { JSX } from 'react';

import { GamePlayerStage, type PlayerReportReason } from './game-player-stage.js';
import { useGamePlayer, type UseGamePlayerOptions } from './use-game-player.js';

export interface GamePlayerProps extends UseGamePlayerOptions {
  /** Shown as "Report a problem" when a game does not load (`GamePlayerStage`); the admin passes none. */
  readonly onReport?: ((reason: PlayerReportReason) => void) | undefined;
  readonly className?: string | undefined;
}

export function GamePlayer({ onReport, className, ...options }: GamePlayerProps): JSX.Element {
  const player = useGamePlayer(options);
  return <GamePlayerStage player={player} onReport={onReport} className={className} />;
}
