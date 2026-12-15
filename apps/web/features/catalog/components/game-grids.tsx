import type { PublicGameSummary } from '@zappyo/validation';
import { cn } from '@zappyo/ui';
import type { CSSProperties, JSX, ReactNode } from 'react';

import { GameCard } from './game-card';
import { GameTile } from './game-tile';

/** The tile size of a `TileGrid` in pixels: one setting, 118 by default (ui-ux-design-system.md 6). */
export const DEFAULT_TILE_SIZE_PX = 118;

type TileStyle = CSSProperties & { '--tile': string };

function tileStyle(tileSize: number): TileStyle {
  return { '--tile': `${String(tileSize)}px` };
}

/** The tile grid classes, shared with its skeleton so both have the same size. */
const TILE_GRID =
  'grid grid-flow-row-dense auto-rows-[var(--tile)] grid-cols-[repeat(auto-fill,minmax(var(--tile),1fr))] gap-3';

/** The card grid classes, shared with its skeleton. */
const CARD_GRID = 'grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-x-4 gap-y-4.5';

export type TileGridProps = {
  games: readonly PublicGameSummary[];
  /** Positions (0-based) of the tiles drawn 2×2. */
  largeTilePositions?: readonly number[];
  tileSize?: number;
  /** Gives the first tile image priority: only when the grid is the page's largest paint. */
  priorityFirst?: boolean;
  className?: string;
};

/** A dense grid of square `GameTile`s, some of them 2×2 (ui-ux-design-system.md 7.5). */
export function TileGrid({
  games,
  largeTilePositions = [],
  tileSize = DEFAULT_TILE_SIZE_PX,
  priorityFirst = false,
  className,
}: TileGridProps): JSX.Element {
  return (
    <ul className={cn(TILE_GRID, className)} style={tileStyle(tileSize)}>
      {games.map((game, position) => {
        const isLarge = largeTilePositions.includes(position);
        return (
          <li key={game.slug} className={cn('grid', isLarge && 'col-span-2 row-span-2')}>
            <GameTile
              game={game}
              size={isLarge ? '2x2' : '1x1'}
              priority={priorityFirst && position === 0}
            />
          </li>
        );
      })}
    </ul>
  );
}

export type GameGridProps = {
  games: readonly PublicGameSummary[];
  /** The marker of each card, for example the favourite heart, by game slug. */
  markerFor?: ((game: PublicGameSummary) => ReactNode) | undefined;
  priorityFirst?: boolean;
  className?: string;
};

/** The list-page grid of 4:3 `GameCard`s (ui-ux-design-system.md 7.5). */
export function GameGrid({
  games,
  markerFor,
  priorityFirst = false,
  className,
}: GameGridProps): JSX.Element {
  return (
    <ul className={cn(CARD_GRID, className)}>
      {games.map((game, position) => (
        <li key={game.slug}>
          <GameCard
            game={game}
            priority={priorityFirst && position === 0}
            marker={markerFor?.(game)}
          />
        </li>
      ))}
    </ul>
  );
}

export { CARD_GRID, TILE_GRID, tileStyle };
