import { IconButton } from '@zappyo/ui';
import { Maximize2, Minimize2, RotateCcw } from 'lucide-react';
import Image from 'next/image';
import type { JSX, ReactNode } from 'react';

export type PlayerActionBarProps = {
  title: string;
  iconUrl: string | null;
  /** Restart works only while the game is playing. */
  canRestart: boolean;
  onRestart: () => void;
  /** Whether this game may go fullscreen; the button is left out when not. */
  canFullscreen: boolean;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  /** More buttons, drawn before Restart: the favorite heart. */
  actions?: ReactNode;
};

/**
 * The bar under the player stage (kyp/frontend/ui-ux-design-system.md, `PlayerActionBar`). Phase 2 shows
 * the game's icon and name, Restart and Fullscreen; Phase 3 adds the favorite heart through `actions`, then
 * votes and Share.
 */
export function PlayerActionBar({
  title,
  iconUrl,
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
        <p className="truncate text-title-small">{title}</p>
      </div>
      <div className="flex items-center gap-1.5">
        {actions}
        <IconButton
          size="action"
          aria-label="Restart the game"
          disabled={!canRestart}
          onClick={onRestart}
        >
          <RotateCcw aria-hidden="true" />
        </IconButton>
        {canFullscreen ? (
          <IconButton
            size="action"
            variant="solid"
            aria-label={isFullscreen ? 'Leave fullscreen' : 'Play fullscreen'}
            aria-pressed={isFullscreen}
            onClick={onToggleFullscreen}
          >
            {isFullscreen ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
          </IconButton>
        ) : null}
      </div>
    </div>
  );
}
