'use client';

/**
 * The whole player in one element, for a page without its own action bar (the admin preview). The website
 * uses `useGamePlayer` and `GamePlayerStage` directly, so its action bar can call Restart and Fullscreen.
 */
import type { JSX } from 'react';

import { GamePlayerStage } from './game-player-stage.js';
import { useGamePlayer, type UseGamePlayerOptions } from './use-game-player.js';

export interface GamePlayerProps extends UseGamePlayerOptions {
  readonly onReportProblem?: (() => void) | undefined;
  readonly className?: string | undefined;
}

export function GamePlayer({
  onReportProblem,
  className,
  ...options
}: GamePlayerProps): JSX.Element {
  const player = useGamePlayer(options);
  return (
    <GamePlayerStage player={player} onReportProblem={onReportProblem} className={className} />
  );
}
