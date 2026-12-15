'use client';

import Link from 'next/link';
import type { JSX, ReactNode } from 'react';

import { Button, EmptyState, ErrorState } from '@zappyo/ui';

import { GameGrid, GameGridSkeleton } from '@/features/catalog';
import { favoriteMarkerFor } from '@/features/favorites';
import { useGameTiles } from '@/hooks/use-game-tiles';
import { routes } from '@/lib/routes';

import { useRecentlyPlayed } from '../hooks/use-recently-played';

/**
 * The games of `/recently-played`, drawn in the browser from the device list (FE-0005), newest first. A
 * game players can no longer see is not shown; it stays on the device in case it comes back.
 */
export function RecentlyPlayedList(): JSX.Element {
  const { slugs } = useRecentlyPlayed();
  const { status, games, retry } = useGameTiles(slugs);

  let content: ReactNode;
  if (status === 'failed') {
    content = (
      <ErrorState
        title="We could not load your games"
        description="Check your connection and try again."
        onRetry={retry}
      />
    );
  } else if (status === 'loading') {
    content = <GameGridSkeleton label="Loading your recently played games" />;
  } else {
    content =
      games.length === 0 ? (
        <EmptyState
          title="Nothing played yet"
          description="The games you play show up here, newest first."
          action={
            <Button asChild variant="accent" size="lg">
              <Link href={routes.games()}>Browse all games</Link>
            </Button>
          }
        />
      ) : (
        <GameGrid games={games} markerFor={favoriteMarkerFor} />
      );
  }

  return <div aria-live="polite">{content}</div>;
}
