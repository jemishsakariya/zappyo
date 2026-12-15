'use client';

import type { JSX } from 'react';

import { HorizontalStrip, SectionHeader } from '@/features/catalog';
import { useGameTiles } from '@/hooks/use-game-tiles';
import { routes } from '@/lib/routes';

import { useRecentlyPlayed } from '../hooks/use-recently-played';

import { ContinueCard } from './continue-card';

export type RecentlyPlayedSectionProps = {
  title: string;
  /** The heading's id, which names the section. */
  headingId: string;
  /** The most games the strip shows (the section's setting). */
  limit: number;
};

/**
 * The homepage's "Continue playing" section: the games this device played last, with a "History" link. It is
 * drawn only when there is a game to show, so a new visitor never sees an empty block.
 */
export function RecentlyPlayedSection({
  title,
  headingId,
  limit,
}: RecentlyPlayedSectionProps): JSX.Element | null {
  const { slugs } = useRecentlyPlayed();
  const { status, games } = useGameTiles(slugs === null ? null : slugs.slice(0, limit));
  if (status !== 'ready' || games.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3.5">
      <SectionHeader
        title={title}
        headingId={headingId}
        link={{ label: 'History', href: routes.recentlyPlayed() }}
      />
      <HorizontalStrip label={`${title}, scrolls sideways`}>
        {games.map((game) => (
          <li key={game.slug}>
            <ContinueCard game={game} />
          </li>
        ))}
      </HorizontalStrip>
    </section>
  );
}
