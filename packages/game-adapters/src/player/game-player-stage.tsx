'use client';

/**
 * The player stage (kyp/frontend/ui-ux-design-system.md, "Player stage"; game-player.md section 3): one
 * screen per state over the stage background, and the game's iframe in `loading` and `playing` only.
 *
 * - While loading, the iframe already fills the stage under the loading screen, so the game loads inside
 *   it at its real size.
 * - When the state changes after a visitor's action, focus moves to the new screen: into the game when it
 *   plays, to the screen's button, or to the stage. Focus elsewhere on the page is left alone.
 * - In fullscreen, the stage covers the screen and the game keeps its shape, letterboxed.
 * - The host's `overlay` (the website's ad break, P5-FE-08) is drawn inside the game's box, over the game
 *   and the state screens, so it shows in fullscreen too. When the state changes, an overlay element marked
 *   `data-player-overlay-focus` takes the focus before the screen under it.
 */
import { Button, cn } from '@zappyo/ui';
import { Minimize2, Play } from 'lucide-react';
import { useEffect, useRef, type CSSProperties, type JSX, type ReactNode } from 'react';

import {
  ADVERT_COPY,
  deviceLine,
  errorCopy,
  loadingLabel,
  PROBLEM_COPY,
  rotateCopy,
  TIMEOUT_COPY,
  unsupportedCopy,
  WARNING_COPY,
  type StageCopy,
} from './player-copy.js';
import { UNSUPPORTED_REASONS, type UnsupportedReason } from '../checks/checks.js';
import type { PlayableGame } from '../types.js';
import type { PlayerSnapshot } from './player-machine.js';
import type { GamePlayerHandle } from './use-game-player.js';

/**
 * The report reason a player screen suggests: the game did not load. The same key as the game report's
 * reason (`game_reports.reason`), so the report dialog can pre-select it (P6-FE-08).
 */
export const NOT_LOADING_REPORT_REASON = 'NOT_LOADING';

/** A reason the player suggests when the visitor reports a problem from one of its screens. */
export type PlayerReportReason = typeof NOT_LOADING_REPORT_REASON;

export interface GamePlayerStageProps {
  readonly player: GamePlayerHandle;
  /**
   * Shown as "Report a problem" on the screens of a game that did not load (timeout, error, a game set
   * up wrongly) when given; called with the reason to pre-select (decision 0028 section 8). The website
   * passes it; the admin preview does not, and shows no such button.
   */
  readonly onReport?: ((reason: PlayerReportReason) => void) | undefined;
  readonly className?: string | undefined;
  /**
   * Drawn over the game and the state screens, inside the stage (an ad break); nothing when not given. Mark
   * the element that should take the focus with `data-player-overlay-focus`.
   */
  readonly overlay?: ReactNode;
}

const RATIO_PATTERN = /^([1-9][0-9]?):([1-9][0-9]?)$/;

/** The game's `width:height` as numbers; 16:9 when the value is not one. */
export function parseAspectRatio(aspectRatio: string): { width: number; height: number } {
  const match = RATIO_PATTERN.exec(aspectRatio);
  return match === null
    ? { width: 16, height: 9 }
    : { width: Number(match[1]), height: Number(match[2]) };
}

/** In `unsupported`, the snapshot's reason is always a check's reason code. */
function isUnsupportedReason(reason: PlayerSnapshot['reason']): reason is UnsupportedReason {
  return UNSUPPORTED_REASONS.some((known) => known === reason);
}

function GameIcon({ game, size }: { game: PlayableGame; size: 'large' | 'small' }): JSX.Element {
  const classes =
    size === 'large'
      ? 'size-28 rounded-[28px] border-3 border-white shadow-icon'
      : 'size-18 rounded-xl';
  if (game.iconUrl === null) {
    return (
      <span
        aria-hidden="true"
        className={cn(classes, 'grid place-items-center bg-acc-fill text-title-intro text-white')}
      >
        {game.title.charAt(0).toUpperCase()}
      </span>
    );
  }
  return <img src={game.iconUrl} alt="" className={cn(classes, 'object-cover')} />;
}

/** The rotate prompt for this game: only a game that wants one orientation ever needs it. */
function rotateCopyFor(game: PlayableGame): StageCopy {
  return rotateCopy(game.orientation === 'PORTRAIT' ? 'PORTRAIT' : 'LANDSCAPE');
}

/** The centre column of the loading, error, timeout, unsupported and rotate screens. */
function StageColumn({
  game,
  copy,
  role,
  children,
}: {
  game: PlayableGame;
  copy: StageCopy;
  role: 'status' | 'alert';
  children?: ReactNode;
}): JSX.Element {
  return (
    <div className="absolute inset-0 z-10 grid place-items-center bg-stage p-4">
      <div
        role={role}
        className="flex w-[min(320px,70%)] flex-col items-center gap-3.5 text-center"
      >
        <GameIcon game={game} size="small" />
        <p className="text-title-small text-white">{copy.title}</p>
        <p className="text-body-sm text-white/80">{copy.help}</p>
        {children === undefined ? null : (
          <div className="flex flex-wrap justify-center gap-2">{children}</div>
        )}
      </div>
    </div>
  );
}

function IdleScreen({ player }: { player: GamePlayerHandle }): JSX.Element {
  const { game, view } = player;
  return (
    // A size container: on a short stage (a phone, a wide game) the big icon would push the title and the Play
    // button out of view, so it is left out there; the action bar below the stage still shows the icon.
    <div className="absolute inset-0 grid place-items-center overflow-hidden [container-type:size]">
      {game.artworkUrl === null ? null : (
        <img
          src={game.artworkUrl}
          alt=""
          className="absolute inset-0 size-full object-cover opacity-45"
        />
      )}
      <div aria-hidden="true" className="absolute inset-0 bg-(image:--stage-overlay)" />
      <div className="relative flex flex-col items-center gap-4 p-4 text-center">
        <div className="[@container(max-height:319px)]:hidden">
          <GameIcon game={game} size="large" />
        </div>
        <p className="text-title-intro text-white">{game.title}</p>
        <Button
          variant="warm"
          size="play"
          onClick={player.play}
          aria-label={`Play ${game.title}`}
          data-player-focus=""
        >
          <Play aria-hidden="true" className="size-5 fill-current" />
          Play
        </Button>
        <p className="text-meta text-white/80">{deviceLine(game)}</p>
        {view.warnings.map((warning) => (
          <p key={warning} className="text-meta text-white/80">
            {WARNING_COPY[warning]}
          </p>
        ))}
      </div>
    </div>
  );
}

function LoadingScreen({ player }: { player: GamePlayerHandle }): JSX.Element {
  const { game, view } = player;
  const { progress } = view;
  const label = loadingLabel(game.title, progress);
  return (
    <div className="absolute inset-0 z-10 grid place-items-center bg-stage p-4">
      <div
        role="status"
        className="flex w-[min(320px,70%)] flex-col items-center gap-3.5 text-center"
      >
        <GameIcon game={game} size="small" />
        <p className="text-body-sm font-bold text-white">{label}</p>
        <div
          role="progressbar"
          aria-label={`Loading ${game.title}`}
          aria-valuemin={0}
          aria-valuemax={100}
          {...(progress === null ? {} : { 'aria-valuenow': Math.round(progress) })}
          className="h-2 w-full overflow-hidden rounded-[8px] bg-progress-track"
        >
          {progress === null ? (
            <div className="h-full w-2/5 rounded-[8px] bg-acc motion-safe:animate-pulse" />
          ) : (
            <div className="h-full rounded-[8px] bg-acc" style={{ width: `${progress}%` }} />
          )}
        </div>
      </div>
    </div>
  );
}

/** The screen over the stage for every state but `playing`. */
function StateScreen({
  player,
  onReport,
}: {
  player: GamePlayerHandle;
  onReport: ((reason: PlayerReportReason) => void) | undefined;
}): JSX.Element | null {
  const { game, view } = player;
  const { snapshot } = view;
  const reportButton =
    onReport === undefined ? null : (
      <Button
        variant="soft"
        size="action"
        onClick={() => {
          onReport(NOT_LOADING_REPORT_REASON);
        }}
      >
        Report a problem
      </Button>
    );
  const retryButton =
    snapshot.retriesLeft > 0 ? (
      <Button variant="accent" size="action" onClick={player.retry} data-player-focus="">
        Retry
      </Button>
    ) : null;

  if (view.problem !== null) {
    return (
      <StageColumn game={game} copy={PROBLEM_COPY} role="alert">
        {reportButton}
      </StageColumn>
    );
  }
  switch (snapshot.state) {
    case 'idle':
      return <IdleScreen player={player} />;
    // The checks run at once when Play is pressed, so `checking` is never painted: it looks like loading.
    case 'checking':
    case 'loading':
      return <LoadingScreen player={player} />;
    case 'playing':
      return null;
    case 'rotate':
      return <StageColumn game={game} copy={rotateCopyFor(game)} role="status" />;
    case 'advert':
      return <StageColumn game={game} copy={ADVERT_COPY} role="status" />;
    case 'unsupported': {
      const { reason } = snapshot;
      return (
        <StageColumn
          game={game}
          copy={isUnsupportedReason(reason) ? unsupportedCopy(reason, game) : errorCopy(0)}
          role="alert"
        >
          {reason === 'offline' ? (
            <Button variant="accent" size="action" onClick={player.startOver} data-player-focus="">
              Try again
            </Button>
          ) : undefined}
        </StageColumn>
      );
    }
    case 'timeout':
      return (
        <StageColumn game={game} copy={TIMEOUT_COPY} role="alert">
          {retryButton}
          {reportButton}
        </StageColumn>
      );
    case 'error':
      return (
        <StageColumn game={game} copy={errorCopy(snapshot.retriesLeft)} role="alert">
          {retryButton}
          {reportButton}
        </StageColumn>
      );
  }
}

export function GamePlayerStage({
  player,
  onReport,
  className,
  overlay = null,
}: GamePlayerStageProps): JSX.Element {
  const { game, view, fullscreen, bindContainer, bindFrame } = player;
  const { state } = view.snapshot;
  const hasFrame = view.problem === null && (state === 'loading' || state === 'playing');
  const ratio = parseAspectRatio(game.aspectRatio);
  const isFullscreen = fullscreen.mode !== 'off';
  const boxStyle: CSSProperties = {
    aspectRatio: `${ratio.width} / ${ratio.height}`,
    ...(isFullscreen
      ? { width: `min(100cqw, calc(100cqh * ${ratio.width} / ${ratio.height}))` }
      : {}),
  };

  const boxRef = useRef<HTMLDivElement>(null);
  const focusedFor = useRef<string | null>(null);
  useEffect(() => {
    const box = boxRef.current;
    const isFirst = focusedFor.current === null;
    // The same state again: React's development double run, or a new player that is idle again.
    if (box === null || focusedFor.current === state) {
      return;
    }
    focusedFor.current = state;
    const active = document.activeElement;
    const isFocusOurs = active === null || active === document.body || box.contains(active);
    if (isFirst || !isFocusOurs) {
      return;
    }
    const target =
      box.querySelector<HTMLElement>('[data-player-overlay-focus]') ??
      box.querySelector<HTMLElement>(state === 'playing' ? 'iframe' : '[data-player-focus]') ??
      box;
    target.focus();
  }, [state]);

  return (
    <div
      ref={bindContainer}
      className={cn(
        'relative bg-stage text-white',
        isFullscreen && 'grid place-items-center [container-type:size]',
        fullscreen.mode === 'fill' && 'fixed inset-0 z-50',
        className,
      )}
    >
      <div
        ref={boxRef}
        tabIndex={-1}
        className="relative w-full overflow-hidden outline-none"
        style={boxStyle}
      >
        {hasFrame && view.frameSpec !== null ? (
          <iframe
            key={view.frameKey}
            ref={bindFrame}
            src={view.frameSpec.src}
            title={view.frameSpec.title}
            sandbox={view.frameSpec.sandbox}
            allow={view.frameSpec.allow}
            referrerPolicy={view.frameSpec.referrerPolicy}
            className="absolute inset-0 size-full border-0"
          />
        ) : null}
        <StateScreen player={player} onReport={onReport} />
        {overlay}
        {fullscreen.needsRotation ? (
          <StageColumn game={game} copy={rotateCopyFor(game)} role="status" />
        ) : null}
      </div>
      {isFullscreen ? (
        <Button
          variant="soft"
          size="action"
          onClick={fullscreen.exit}
          className="absolute top-3 right-3 z-20"
        >
          <Minimize2 aria-hidden="true" className="size-4" />
          Exit fullscreen
        </Button>
      ) : null}
    </div>
  );
}
