import type { PublicGameSummary } from '@zappyo/validation';
import Link from 'next/link';
import type { JSX } from 'react';

import { formatCompactCount, GameArt } from '@/features/catalog';
import { routes } from '@/lib/routes';

export type RelatedPanelProps = {
  games: readonly PublicGameSummary[];
};

/** "92% liked · 2.3M plays": only the facts the game has. */
export function relatedMeta(game: PublicGameSummary): string {
  const parts: string[] = [];
  if (game.rating !== null) {
    parts.push(`${String(game.rating.likePercent)}% liked`);
  }
  if (game.playsCount > 0) {
    parts.push(`${formatCompactCount(game.playsCount)} plays`);
  }
  return parts.join(' · ');
}

/**
 * "More like this" beside the game (ui-ux-design-system.md 7.4, `RelatedPanel` of `RelatedRow`): the games
 * the API picks, same category first. Nothing when there are none.
 */
export function RelatedPanel({ games }: RelatedPanelProps): JSX.Element | null {
  if (games.length === 0) {
    return null;
  }
  return (
    <section
      aria-labelledby="more-like-this"
      className="flex flex-col gap-2.5 rounded-[20px] bg-surf p-4"
    >
      <h2 id="more-like-this" className="text-title-small">
        More like this
      </h2>
      <ul className="flex flex-col">
        {games.map((game) => {
          const meta = relatedMeta(game);
          return (
            <li key={game.slug}>
              <Link
                href={routes.game(game.slug)}
                className="flex items-center gap-3 rounded-[14px] p-1.5 text-ink no-underline transition-colors hover:bg-surf2"
              >
                <GameArt game={game} sizes="72px" className="h-13.5 w-18 shrink-0 rounded-[10px]" />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-body-sm font-bold">{game.title}</span>
                  {meta === '' ? null : (
                    <span className="truncate text-meta-sm text-mute">{meta}</span>
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
