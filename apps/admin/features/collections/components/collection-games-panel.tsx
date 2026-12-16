'use client';

import { COLLECTION_MAX_GAMES, type AdminCollection } from '@zappyo/validation';
import { ListPlus } from 'lucide-react';
import { useRef, useState, type JSX } from 'react';

import { Button } from '@zappyo/ui';

import { toast } from '@/components/feedback/toast-store';
import { FormSection } from '@/components/form';
import { GamePickerDialog, type PickedGame } from '@/components/pickers/game-picker';
import { PickedGameRow } from '@/components/pickers/picked-game-row';
import { SortableList } from '@/components/sortable';
import { WEBSITE_UPDATE_NOTE } from '@/lib/public-site';

import { useReplaceCollectionGames } from '../api/collections.queries';

import { gamesText } from './collections.columns';

type CollectionGamesPanelProps = {
  /** The collection as last saved: its games, and the `updatedAt` each save sends. */
  collection: AdminCollection;
  /** After a save: the form keeps the new `updatedAt`. */
  onSaved: (collection: AdminCollection) => void;
  /** The list only, with nothing to change: for an SEO Manager (decision 0025 point 3). */
  readOnly?: boolean | undefined;
};

/**
 * The collection's games in their order (P3-AD-05): Choose games… opens the game picker, a row is dragged
 * (or moved from the keyboard) to reorder, and Remove takes a game out. Each change saves the whole list at
 * once with the `updatedAt` read. A game players cannot see is marked; the website leaves it out.
 */
export function CollectionGamesPanel({
  collection,
  onSaved,
  readOnly = false,
}: CollectionGamesPanelProps): JSX.Element {
  const replace = useReplaceCollectionGames();
  const [picking, setPicking] = useState(false);
  // The Choose button, which gets focus back when the picker closes.
  const chooseButton = useRef<HTMLElement | null>(null);
  const games = collection.games;

  async function save(next: readonly PickedGame[]): Promise<void> {
    const saved = await replace.mutateAsync({
      collectionId: collection.id,
      body: { gameIds: next.map((game) => game.id), updatedAt: collection.updatedAt },
    });
    onSaved(saved);
  }

  /** Remove and the picker: their own toasts (the sortable list has its own for the order). */
  function saveWithToast(next: readonly PickedGame[], done: string): void {
    save(next).then(
      () => {
        toast.success(`${done} ${WEBSITE_UPDATE_NOTE}`);
      },
      (error: unknown) => {
        toast.error(error, 'The games could not be saved. Please try again.');
      },
    );
  }

  const hidden = games.filter((game) => !game.isVisibleToPlayers).length;

  return (
    <FormSection title="Games">
      <p className="text-body-sm text-mute">
        {games.length === 0
          ? 'No games yet. The collection page shows its games in the order of this list.'
          : `${gamesText(games.length)}, shown in this order.`}
        {hidden > 0
          ? ` ${gamesText(hidden)} not visible to players ${hidden === 1 ? 'is' : 'are'} left out of the website.`
          : ''}
      </p>
      {readOnly && games.length > 0 ? (
        <ol
          aria-label={`Games of ${collection.title}`}
          className="flex flex-col gap-1 text-body-sm"
        >
          {games.map((game) => (
            <li key={game.id}>{game.title}</li>
          ))}
        </ol>
      ) : null}
      {readOnly || games.length === 0 ? null : (
        <SortableList
          label={`Games of ${collection.title}`}
          items={games}
          getId={(game) => game.id}
          getLabel={(game) => game.title}
          disabled={replace.isPending}
          onReorder={(orderedIds) => {
            const byId = new Map(games.map((game) => [game.id, game]));
            return save(orderedIds.flatMap((gameId) => byId.get(gameId) ?? []));
          }}
          renderItem={(game) => (
            <PickedGameRow
              game={game}
              disabled={replace.isPending}
              onRemove={() => {
                saveWithToast(
                  games.filter((item) => item.id !== game.id),
                  `${game.title} removed.`,
                );
              }}
            />
          )}
        />
      )}
      {readOnly ? null : (
        <>
          <div>
            <Button
              type="button"
              disabled={replace.isPending}
              onClick={(event) => {
                chooseButton.current = event.currentTarget;
                setPicking(true);
              }}
            >
              <ListPlus aria-hidden="true" />
              Choose games…
            </Button>
          </div>
          <GamePickerDialog
            open={picking}
            onOpenChange={setPicking}
            title={`Choose the games of ${collection.title}`}
            selected={games}
            limit={COLLECTION_MAX_GAMES}
            onPick={(picked) => {
              saveWithToast(picked, 'Games saved.');
            }}
            returnFocusTo={chooseButton}
          />
        </>
      )}
    </FormSection>
  );
}
