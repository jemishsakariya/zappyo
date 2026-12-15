import { cn, Skeleton } from '@zappyo/ui';
import type { JSX } from 'react';

import { CARD_GRID, DEFAULT_TILE_SIZE_PX, TILE_GRID, tileStyle } from './game-grids';

type SkeletonGridProps = {
  /** How many tiles or cards to draw. */
  count?: number;
  /** The accessible name of the busy region. */
  label?: string;
  className?: string;
};

/** A card while it loads: a 4:3 block and two text bars (ui-ux-design-system.md section 8). */
export function GameCardSkeleton({
  variant = 'list',
}: {
  variant?: 'list' | 'strip';
}): JSX.Element {
  const isStrip = variant === 'strip';
  return (
    <div className={cn('flex flex-col gap-2', isStrip && 'w-55 shrink-0')}>
      <Skeleton className={cn('rounded-lg', isStrip ? 'aspect-16/10' : 'aspect-4/3')} />
      <Skeleton className="h-4 w-3/4" />
      <Skeleton className="h-3 w-1/2" />
    </div>
  );
}

/** A `TileGrid` while it loads: square tiles with the tile radius, in the same grid. */
export function TileGridSkeleton({
  count = 12,
  label = 'Loading games',
  className,
}: SkeletonGridProps): JSX.Element {
  return (
    <div
      role="status"
      aria-label={label}
      className={cn(TILE_GRID, className)}
      style={tileStyle(DEFAULT_TILE_SIZE_PX)}
    >
      {Array.from({ length: count }, (_, index) => (
        <Skeleton key={index} className="rounded-xl" />
      ))}
    </div>
  );
}

/** A `GameGrid` while it loads: card skeletons in the same grid. */
export function GameGridSkeleton({
  count = 12,
  label = 'Loading games',
  className,
}: SkeletonGridProps): JSX.Element {
  return (
    <div role="status" aria-label={label} className={cn(CARD_GRID, className)}>
      {Array.from({ length: count }, (_, index) => (
        <GameCardSkeleton key={index} />
      ))}
    </div>
  );
}
