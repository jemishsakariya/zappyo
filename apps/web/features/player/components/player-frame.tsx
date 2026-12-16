'use client';

import {
  GamePlayerStage,
  useGamePlayer,
  type FrameHosting,
  type PlayableGame,
  type PlayerControllerCallbacks,
} from '@zappyo/game-adapters';
import type { JSX, ReactNode } from 'react';

import { AdBreakOverlay } from './ad-break-overlay';
import { PlayerActionBar } from './player-action-bar';
import { usePlayerAds, type PlayerAds } from './use-player-ads';

export type PlayerFrameProps = {
  game: PlayableGame;
  /** Where hosted games live, from the server's configuration. */
  hosting: FrameHosting;
  /** The developer's name for the action bar's "by {developer}" line. */
  developer?: string;
  /** More buttons for the action bar, drawn before Restart: the votes, the favorite heart and Share. */
  actions?: ReactNode;
  /** Called each time the game reaches its ready screen (after Play and after Restart). */
  onReady?: () => void;
  /** Keeps the game's saved progress (SDK `saveProgress`); without it saves are refused. */
  onProgressSave?: PlayerControllerCallbacks['onProgressSave'];
  /** The game's saved progress (SDK `loadProgress`); without it loads answer `null`. */
  onProgressLoad?: PlayerControllerCallbacks['onProgressLoad'];
  /** In-game ads (the pre-game ad and the game's breaks); without it the player runs none. */
  ads?: PlayerAds;
};

/**
 * The game page's player (kyp/frontend/ui-ux-design-system.md, `PlayerFrame`): the stage on top, the action
 * bar below, both driven by one player. The game's frame exists only after Play (game-player.md section 1).
 * Problems that stop the game show on the stage's error screen; the website has no error reporting yet
 * (decision 0011), so they are not sent anywhere. An ad break draws its overlay inside the stage (P5-FE-08).
 */
export function PlayerFrame({
  game,
  hosting,
  developer = '',
  actions,
  onReady,
  onProgressSave,
  onProgressLoad,
  ads,
}: PlayerFrameProps): JSX.Element {
  const { adBreaks, bindContainer } = usePlayerAds(ads);
  const player = useGamePlayer({
    game,
    hosting,
    ...(onReady === undefined ? {} : { onReady }),
    ...(onProgressSave === undefined ? {} : { onProgressSave }),
    ...(onProgressLoad === undefined ? {} : { onProgressLoad }),
    ...(adBreaks === undefined ? {} : { adBreaks }),
  });
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surf">
      <GamePlayerStage
        player={player}
        overlay={
          player.view.adBreak === null ? null : <AdBreakOverlay bindContainer={bindContainer} />
        }
      />
      <PlayerActionBar
        title={game.title}
        iconUrl={game.iconUrl}
        developer={developer}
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
