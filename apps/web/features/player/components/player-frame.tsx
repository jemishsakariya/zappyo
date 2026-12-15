'use client';

import {
  GamePlayerStage,
  useGamePlayer,
  type FrameHosting,
  type PlayableGame,
} from '@zappyo/game-adapters';
import type { JSX, ReactNode } from 'react';

import { PlayerActionBar } from './player-action-bar';

export type PlayerFrameProps = {
  game: PlayableGame;
  /** Where hosted games live, from the server's configuration. */
  hosting: FrameHosting;
  /** More buttons for the action bar, drawn before Restart: the favorite heart. */
  actions?: ReactNode;
  /** Called each time the game reaches its ready screen (after Play and after Restart). */
  onReady?: () => void;
};

/**
 * The game page's player (kyp/frontend/ui-ux-design-system.md, `PlayerFrame`): the stage on top, the action
 * bar below, both driven by one player. The game's frame exists only after Play (game-player.md section 1).
 * Problems that stop the game show on the stage's error screen; the website has no error reporting yet
 * (decision 0011), so they are not sent anywhere.
 */
export function PlayerFrame({ game, hosting, actions, onReady }: PlayerFrameProps): JSX.Element {
  const player = useGamePlayer(
    onReady === undefined ? { game, hosting } : { game, hosting, onReady },
  );
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surf">
      <GamePlayerStage player={player} />
      <PlayerActionBar
        title={game.title}
        iconUrl={game.iconUrl}
        canRestart={player.canRestart}
        onRestart={player.restart}
        canFullscreen={player.canFullscreen}
        isFullscreen={player.fullscreen.mode !== 'off'}
        onToggleFullscreen={player.fullscreen.toggle}
        actions={actions}
      />
    </div>
  );
}
