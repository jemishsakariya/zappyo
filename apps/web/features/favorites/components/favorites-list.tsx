'use client';

import type { PublicGameSummary } from '@zappyo/validation';
import { Heart } from 'lucide-react';
import Link from 'next/link';
import type { JSX, ReactNode } from 'react';

import { Button, EmptyState, ErrorState } from '@zappyo/ui';

import { GameGrid, GameGridSkeleton } from '@/features/catalog';
import { useGameTiles } from '@/hooks/use-game-tiles';
import { routes } from '@/lib/routes';

import { useFavorites } from '../hooks/use-favorites';

type RemoveButtonProps = { game: PublicGameSummary; onRemove: (slug: string) => void };

/** The heart on a card of the favorites page: here it takes the game off the list. */
function RemoveButton({ game, onRemove }: RemoveButtonProps): JSX.Element {
  return (
    <button
      type="button"
      aria-label={`Remove ${game.title} from favorites`}
      onClick={() => {
        onRemove(game.slug);
      }}
      className="grid size-6.5 cursor-pointer place-items-center rounded-pill bg-surf text-acc"
    >
      <Heart aria-hidden="true" className="size-3.5 fill-current" />
    </button>
  );
}

/**
 * The games of `/favorites`, drawn in the browser from the device list (FE-0005), with `useGameTiles`:
 * removing a game needs no new call. A game players can no longer see is not shown; it stays on the device
 * in case it comes back.
 */
export function FavoritesList(): JSX.Element {
  const { slugs, remove } = useFavorites();
  const { status, games, retry } = useGameTiles(slugs);

  let content: ReactNode;
  if (status === 'failed') {
    content = (
      <ErrorState
        title="We could not load your favorites"
        description="Check your connection and try again."
        onRetry={retry}
      />
    );
  } else if (status === 'loading') {
    content = <GameGridSkeleton label="Loading your favorites" />;
  } else {
    content =
      games.length === 0 ? (
        <EmptyState
          title="No favorites yet"
          description="Tap the heart under any game to save it here."
          action={
            <Button asChild variant="accent" size="lg">
              <Link href={routes.games()}>Browse all games</Link>
            </Button>
          }
        />
      ) : (
        <GameGrid
          games={games}
          markerFor={(game) => <RemoveButton game={game} onRemove={remove} />}
        />
      );
  }

  return <div aria-live="polite">{content}</div>;
}
