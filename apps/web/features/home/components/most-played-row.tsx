import type { PublicGameSummary } from '@zappyo/validation';
import Link from 'next/link';
import type { JSX } from 'react';

import { formatCompactCount, GameArt } from '@/features/catalog';
import { routes } from '@/lib/routes';

export type MostPlayedRowProps = {
  /** 1 for the first row. */
  rank: number;
  game: PublicGameSummary;
};

/** "plays · category", leaving out what is unknown: no play count until plays are counted. */
export function mostPlayedMeta(game: PublicGameSummary): string {
  const parts = [
    game.playsCount > 0 ? `${formatCompactCount(game.playsCount)} plays` : null,
    game.primaryCategory?.name ?? null,
  ];
  return parts.filter((part) => part !== null).join(' · ');
}

/** One ranked row of "Most played" (ui-ux-design-system.md 7.2). The row is one link to the game. */
export function MostPlayedRow({ rank, game }: MostPlayedRowProps): JSX.Element {
  const meta = mostPlayedMeta(game);
  return (
    <Link
      href={routes.game(game.slug)}
      className="flex items-center gap-3.5 rounded-lg p-2 text-ink no-underline transition-colors hover:bg-surf"
    >
      <span className="w-7 shrink-0 text-center text-title-empty text-mute">{rank}</span>
      <GameArt game={game} sizes="56px" className="size-14 shrink-0 rounded-md" />
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-body font-bold">{game.title}</span>
        {meta === '' ? null : <span className="truncate text-meta text-mute">{meta}</span>}
      </span>
    </Link>
  );
}
