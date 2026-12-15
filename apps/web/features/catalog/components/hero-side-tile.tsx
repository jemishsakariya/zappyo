import type { PublicGameSummary } from '@zappyo/validation';
import { cn } from '@zappyo/ui';
import Link from 'next/link';
import type { JSX } from 'react';

import { routes } from '@/lib/routes';

import { GameArt } from './game-art';
import { GameBadge } from './game-badge';
import { LIFT_ON_HOVER } from './game-tile';

export type HeroSideTileProps = {
  game: PublicGameSummary;
};

/**
 * One of the four tiles beside the homepage hero (ui-ux-design-system.md 7.2): larger corners and label
 * than a `GameTile`, at least 150px high, and only a lift on hover.
 */
export function HeroSideTile({ game }: HeroSideTileProps): JSX.Element {
  return (
    <Link
      href={routes.game(game.slug)}
      className={cn(
        'relative block min-h-37.5 overflow-hidden rounded-[20px] text-ink no-underline',
        LIFT_ON_HOVER,
      )}
    >
      <GameArt game={game} sizes="(max-width: 900px) 50vw, 20vw" className="absolute inset-0" />
      <GameBadge badge={game.badge} size="lg" className="absolute top-2.5 left-2.5" />
      <span className="absolute inset-x-2.5 bottom-2.5 truncate rounded-sm bg-surf px-2.5 py-1.75 text-body-sm font-bold">
        {game.title}
      </span>
    </Link>
  );
}
