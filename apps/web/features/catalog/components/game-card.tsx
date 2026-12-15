import type { PublicGameSummary } from '@zappyo/validation';
import { cn } from '@zappyo/ui';
import Link from 'next/link';
import type { JSX, ReactNode } from 'react';

import { routes } from '@/lib/routes';

import { GameArt } from './game-art';
import { GameBadge } from './game-badge';
import { GameRating } from './game-rating';
import { LIFT_ON_HOVER } from './game-tile';

/**
 * `list`: a 4:3 thumbnail in a `GameGrid`, rating beside the title. `strip`: a 220px-wide card with a 16:10
 * thumbnail for a horizontal strip ("New this week"), "Category · rating" on a second line.
 */
export type GameCardVariant = 'list' | 'strip';

export type GameCardProps = {
  game: PublicGameSummary;
  variant?: GameCardVariant;
  priority?: boolean;
  /**
   * The top-right marker, for example the heart on a favourite. It sits beside the link, not inside it,
   * so an island can draw it without making the card a client component.
   */
  marker?: ReactNode;
};

/** A game card (ui-ux-design-system.md 7.2): the thumbnail with the title below. The card is one link. */
export function GameCard({
  game,
  variant = 'list',
  priority = false,
  marker,
}: GameCardProps): JSX.Element {
  const isStrip = variant === 'strip';
  return (
    <div className={cn('relative', isStrip && 'w-55 shrink-0')}>
      <Link
        href={routes.game(game.slug)}
        className={cn('flex flex-col gap-2 text-ink no-underline', LIFT_ON_HOVER)}
      >
        <span className="relative block">
          <GameArt
            game={game}
            sizes={isStrip ? '220px' : '(max-width: 640px) 45vw, 200px'}
            priority={priority}
            className={cn('rounded-lg', isStrip ? 'aspect-16/10' : 'aspect-4/3')}
          />
          <GameBadge badge={game.badge} className="absolute top-2 left-2" />
        </span>
        {isStrip ? (
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-body font-bold">{game.title}</span>
            <span className="flex min-w-0 items-center gap-1.5 text-meta text-mute">
              {game.primaryCategory === null ? null : (
                <span className="truncate">{game.primaryCategory.name}</span>
              )}
              {game.primaryCategory !== null && game.rating !== null ? (
                <span aria-hidden="true">·</span>
              ) : null}
              <GameRating rating={game.rating} />
            </span>
          </span>
        ) : (
          <span className="flex min-w-0 items-center justify-between gap-2">
            <span className="truncate text-body font-bold">{game.title}</span>
            <GameRating rating={game.rating} />
          </span>
        )}
      </Link>
      {marker === undefined ? null : <span className="absolute top-2 right-2">{marker}</span>}
    </div>
  );
}
