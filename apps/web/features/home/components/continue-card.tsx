import type { PublicGameSummary } from '@zappyo/validation';
import { Play } from 'lucide-react';
import Link from 'next/link';
import type { JSX } from 'react';

import { GameArt } from '@/features/catalog';
import { routes } from '@/lib/routes';

export type ContinueCardProps = {
  game: PublicGameSummary;
};

/** A game in "Continue playing" (ui-ux-design-system.md 7.2): a small thumbnail, the title and a play mark. */
export function ContinueCard({ game }: ContinueCardProps): JSX.Element {
  return (
    <Link
      href={routes.game(game.slug)}
      className="flex w-62.5 items-center gap-3 rounded-lg border border-line bg-surf p-2.5 text-ink no-underline transition-colors hover:border-acc"
    >
      <GameArt game={game} sizes="60px" className="size-15 shrink-0 rounded-md" />
      <span className="flex min-w-0 grow flex-col">
        <span className="truncate text-body font-bold">{game.title}</span>
        {game.primaryCategory === null ? null : (
          <span className="truncate text-meta-sm text-mute">{game.primaryCategory.name}</span>
        )}
      </span>
      <span
        aria-hidden="true"
        className="grid size-8 shrink-0 place-items-center rounded-pill bg-acc-fill text-white"
      >
        <Play className="size-3.5 fill-current" />
      </span>
    </Link>
  );
}
