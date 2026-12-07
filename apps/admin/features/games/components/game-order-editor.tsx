'use client';

import { ListGamesQuerySchema, type AdminGameListItem } from '@zappyo/validation';
import { ArrowDown, ArrowUp } from 'lucide-react';
import type { JSX } from 'react';

import { IconButton, Skeleton } from '@zappyo/ui';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { LoadingRegion } from '@/components/feedback/skeletons';
import { SortableList } from '@/components/sortable';

import { useGames, useOrderGames } from '../api/games.queries';

/** How many games the manual order places: the first page of the website's lists, and more. */
export const ORDERED_GAMES = 100;

const ORDER_QUERY = ListGamesQuerySchema.parse({
  sort: 'sortOrder',
  page: 1,
  pageSize: ORDERED_GAMES,
});

/**
 * The manual order (P2-AD-09): the first games by their place, to drag or move with the keyboard or the
 * Move up and Move down buttons. Each change saves at once and sends the whole shown list, which the API
 * puts first, in this order, with every other game after them.
 */
export function GameOrderEditor(): JSX.Element {
  const games = useGames(ORDER_QUERY);
  const save = useOrderGames();

  // The list says "Order saved", or snaps back with the error.
  async function reorder(orderedIds: string[]): Promise<void> {
    await save.mutateAsync(orderedIds);
  }

  if (games.isPending) {
    return (
      <LoadingRegion label="Loading the order">
        <div aria-hidden="true" className="flex flex-col gap-2">
          {[0, 1, 2, 3, 4].map((index) => (
            <Skeleton key={index} className="h-14" />
          ))}
        </div>
      </LoadingRegion>
    );
  }
  if (games.isError) {
    return (
      <LoadErrorState
        subject="the games"
        error={games.error}
        onRetry={() => void games.refetch()}
      />
    );
  }
  const items = games.data.data;
  const total = games.data.meta.total;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-body-sm text-mute">
        {total > items.length
          ? `The first ${items.length} of ${total} games. The others follow them.`
          : 'Games higher in the list come first on the website.'}
      </p>
      <SortableList<AdminGameListItem>
        label="Game order"
        items={items}
        getId={(game) => game.id}
        getLabel={(game) => game.title}
        onReorder={reorder}
        renderItem={(game, controls) => (
          <div className="flex min-h-11 flex-1 items-center gap-3">
            <span className="flex-1 font-semibold">{game.title}</span>
            <IconButton
              aria-label={`Move ${game.title} up`}
              disabled={controls.moveUp === null}
              onClick={() => controls.moveUp?.()}
            >
              <ArrowUp />
            </IconButton>
            <IconButton
              aria-label={`Move ${game.title} down`}
              disabled={controls.moveDown === null}
              onClick={() => controls.moveDown?.()}
            >
              <ArrowDown />
            </IconButton>
          </div>
        )}
      />
    </div>
  );
}
