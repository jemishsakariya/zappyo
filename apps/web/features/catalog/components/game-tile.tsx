import type { PublicGameSummary } from '@zappyo/validation';
import { cn } from '@zappyo/ui';
import Link from 'next/link';
import type { JSX } from 'react';

import { routes } from '@/lib/routes';

import { GameArt } from './game-art';
import { GameBadge } from './game-badge';

/**
 * `1x1` is the default tile; `2x2` is a featured tile. The `TileGrid` cell around a 2×2 tile spans two
 * columns and two rows; the tile fills its cell.
 */
export type GameTileSize = '1x1' | '2x2';

export type GameTileProps = {
  game: PublicGameSummary;
  size?: GameTileSize;
  priority?: boolean;
};

/** The hover lift every game tile and card shares (ui-ux-design-system.md section 9). */
export const LIFT_ON_HOVER =
  'transition-[transform,box-shadow] duration-150 hover:-translate-y-0.75';

/**
 * A square game tile in a `TileGrid` (ui-ux-design-system.md 7.2): the artwork fills it, the title sits in
 * a label bar at the bottom, and the badge, if any, in the top-left corner. The whole tile is one link.
 */
export function GameTile({ game, size = '1x1', priority = false }: GameTileProps): JSX.Element {
  const isLarge = size === '2x2';
  return (
    <Link
      href={routes.game(game.slug)}
      data-size={size}
      className={cn(
        'relative block overflow-hidden rounded-xl text-ink no-underline hover:z-2 hover:scale-103 hover:shadow-tile-hover',
        LIFT_ON_HOVER,
      )}
    >
      <GameArt
        game={game}
        sizes={isLarge ? '240px' : '120px'}
        priority={priority}
        className="absolute inset-0"
      />
      <GameBadge
        badge={game.badge}
        size={isLarge ? 'lg' : 'md'}
        className={cn('absolute', isLarge ? 'top-2.5 left-2.5' : 'top-2 left-2')}
      />
      <span
        className={cn(
          'absolute truncate bg-surf font-bold',
          isLarge
            ? 'inset-x-2.5 bottom-2.5 rounded-sm px-2.5 py-1.75 text-body-sm'
            : 'inset-x-2 bottom-2 rounded-[9px] px-2 py-1.25 text-meta-sm',
        )}
      >
        {game.title}
      </span>
    </Link>
  );
}
