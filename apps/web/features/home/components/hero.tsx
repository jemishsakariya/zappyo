import type { PublicGameSummary } from '@zappyo/validation';
import Link from 'next/link';
import type { JSX } from 'react';

import { formatCompactCount, GameArt } from '@/features/catalog';
import { routes } from '@/lib/routes';

import { PlayPill } from './play-pill';

export type HeroProps = {
  game: PublicGameSummary;
  /** The line above the title, for example "Game of the week". */
  label: string;
  /** The game's wide featured image, or `null` to use its thumbnail. */
  imageUrl: string | null;
};

/**
 * The homepage hero (ui-ux-design-system.md 7.2): the artwork fills it and a card at the bottom holds the
 * label and category, the title, the short description, "Play now" and the plays. The whole hero is one
 * link. Its image is the page's largest paint, so it loads first.
 */
export function Hero({ game, label, imageUrl }: HeroProps): JSX.Element {
  const eyebrow = game.primaryCategory === null ? label : `${label} · ${game.primaryCategory.name}`;
  return (
    <Link
      href={routes.game(game.slug)}
      className="relative flex min-h-85 flex-col justify-end overflow-hidden rounded-3xl p-6 text-ink no-underline"
    >
      <GameArt
        game={{ ...game, thumbnailUrl: imageUrl ?? game.thumbnailUrl }}
        sizes="(max-width: 900px) 100vw, 60vw"
        priority
        className="absolute inset-0"
      />
      <span className="relative flex max-w-105 flex-col items-start gap-2.5 rounded-xl bg-surf px-5.5 py-5">
        <span className="rounded-xs bg-acc3 px-2 py-0.75 label-mono text-on-warm">{eyebrow}</span>
        <span className="text-display-hero">{game.title}</span>
        {game.shortDescription === '' ? null : (
          <span className="text-body text-mute">{game.shortDescription}</span>
        )}
        <span className="flex flex-wrap items-center gap-3">
          <PlayPill />
          {game.playsCount > 0 ? (
            <span className="text-meta text-mute">{formatCompactCount(game.playsCount)} plays</span>
          ) : null}
        </span>
      </span>
    </Link>
  );
}
