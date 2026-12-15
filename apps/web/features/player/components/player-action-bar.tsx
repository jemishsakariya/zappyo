import { Button } from '@zappyo/ui';
import { Maximize2, Minimize2, RotateCcw } from 'lucide-react';
import Image from 'next/image';
import type { JSX, ReactNode } from 'react';

export type PlayerActionBarProps = {
  title: string;
  iconUrl: string | null;
  /** The developer's name, shown as "by {developer}" under the title; nothing when empty. */
  developer?: string;
  /** Restart works only while the game is playing. */
  canRestart: boolean;
  onRestart: () => void;
  /** Whether this game may go fullscreen; the button is left out when not. */
  canFullscreen: boolean;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  /** More buttons, drawn before Restart: on the game page, the votes, the favorite heart and Share. */
  actions?: ReactNode;
};

/**
 * The bar under the player stage (kyp/frontend/ui-ux-design-system.md, `PlayerActionBar`). Phase 2 shows
 * the game's icon and name, Restart and Fullscreen; Phase 3 adds the developer's name and, through
 * `actions`, the votes, the favorite heart and Share (P3-FE-13).
 */
export function PlayerActionBar({
  title,
  iconUrl,
  developer = '',
  canRestart,
  onRestart,
  canFullscreen,
  isFullscreen,
  onToggleFullscreen,
  actions,
}: PlayerActionBarProps): JSX.Element {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3">
      <div className="flex min-w-0 items-center gap-3">
        {iconUrl === null ? (
          <span
            aria-hidden="true"
            className="grid size-10 shrink-0 place-items-center rounded-sm bg-acc-fill font-extrabold text-white"
          >
            {title.charAt(0).toUpperCase()}
          </span>
        ) : (
          // The media pipeline has already sized the file, so it skips the Next.js image optimizer.
          <Image
            src={iconUrl}
            alt=""
            width={40}
            height={40}
            unoptimized
            className="size-10 shrink-0 rounded-sm object-cover"
          />
        )}
        <div className="min-w-0">
          <p className="truncate text-title-small">{title}</p>
          {developer === '' ? null : (
            <p className="truncate text-meta-sm text-mute">by {developer}</p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {actions}
        <Button
          size="action"
          aria-label="Restart the game"
          disabled={!canRestart}
          onClick={onRestart}
        >
          <RotateCcw aria-hidden="true" className="size-4" />
          Restart
        </Button>
        {canFullscreen ? (
          <Button
            size="action"
            variant="solid"
            aria-label={isFullscreen ? 'Leave fullscreen' : 'Play fullscreen'}
            aria-pressed={isFullscreen}
            onClick={onToggleFullscreen}
          >
            {isFullscreen ? (
              <Minimize2 aria-hidden="true" className="size-4" />
            ) : (
              <Maximize2 aria-hidden="true" className="size-4" />
            )}
            Fullscreen
          </Button>
        ) : null}
      </div>
    </div>
  );
}
