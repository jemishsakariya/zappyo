'use client';

import type { AdminCollectionGame, AdminGameListItem } from '@zappyo/validation';
import { ImageOff } from 'lucide-react';
import { useEffect, useId, useState, type JSX, type RefObject } from 'react';

import { Button, Dialog, DialogClose, DialogContent, Input, Select } from '@zappyo/ui';

import { SEARCH_DEBOUNCE_MS } from '@/components/data-table/data-table-toolbar';
import { StatusBadge } from '@/components/status-badge';
import { useCan } from '@/hooks/use-can';

import { categoryPathOptions, SHOWN_GAME_MATCHES } from './catalogue';
import { useCategoryTreeChoices, useGameSearch } from './catalogue.queries';

/*
 * The game picker (kyp/adminpanel/screens.md): a dialog that searches the games and lets the admin tick one
 * or many, for hand-picked homepage sections and collections. It keeps the order the games were chosen in:
 * the games already in the list first, each new one at the end. Searching reads `GET /games`, which needs
 * `games.view`; every built-in role that manages collections or the homepage has it.
 */

/** A chosen game, as collections and homepage sections list them. */
export type PickedGame = AdminCollectionGame;

/**
 * A game from the search as a list entry. Players see a published game that is not disabled; the list the
 * API answers after saving says it exactly (a game without a build is also left out).
 */
export function pickedFromListItem(game: AdminGameListItem): PickedGame {
  return {
    id: game.id,
    slug: game.slug,
    title: game.title,
    status: game.status,
    isVisibleToPlayers: game.status === 'PUBLISHED' && !game.isDisabled,
    thumbnail: null,
  };
}

export type GamePickerDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The dialog's title, such as "Choose the games of Racing picks". */
  title: string;
  /** The games chosen now, in their order: they start ticked. */
  selected: readonly PickedGame[];
  /** The most games the list may hold. */
  limit: number;
  /** The whole new list, in order, after "Use these games". */
  onPick: (games: PickedGame[]) => void;
  /** Where focus goes on close: the button that opened the picker. */
  returnFocusTo?: RefObject<HTMLElement | null> | undefined;
  /** Published games only, without the "Include games that are not published" choice (links). */
  publishedOnly?: boolean | undefined;
  /** The button that ends the choice; "Use these games" when left out. */
  pickLabel?: string | undefined;
};

function GameIcon({ url }: { url: string | null }): JSX.Element {
  return (
    <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-sm border border-line bg-surf2">
      {url === null ? (
        <ImageOff aria-hidden="true" className="size-4 text-mute" />
      ) : (
        // A resized variant from the media host; next/image has nothing to optimise.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="size-full object-cover" />
      )}
    </span>
  );
}

/** The search, the filters and the ticked list; mounted only while the dialog is open. */
function PickerBody({
  selected,
  limit,
  onPick,
  publishedOnly = false,
  pickLabel = 'Use these games',
}: Pick<
  GamePickerDialogProps,
  'selected' | 'limit' | 'onPick' | 'publishedOnly' | 'pickLabel'
>): JSX.Element {
  const searchId = useId();
  const categoryId = useId();
  const mayRead = useCan('games.view');
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [includeDrafts, setIncludeDrafts] = useState(false);
  const [chosen, setChosen] = useState<PickedGame[]>([...selected]);
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(text.trim());
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [text]);
  const tree = useCategoryTreeChoices();
  const search = useGameSearch({ text: query, categoryId: category, includeDrafts }, mayRead);
  const games = search.data?.data ?? [];
  const isFull = chosen.length >= limit;
  const chosenIds = new Set(chosen.map((game) => game.id));

  function toggle(game: AdminGameListItem, tick: boolean): void {
    setChosen((current) =>
      tick ? [...current, pickedFromListItem(game)] : current.filter((item) => item.id !== game.id),
    );
  }

  if (!mayRead) {
    return (
      <p role="alert" className="text-body-sm text-danger">
        Choosing games needs the “See games” permission. Ask an admin who manages roles.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 tablet:grid-cols-[1fr_16rem]">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={searchId} className="text-body-sm font-semibold text-ink">
            Find games
          </label>
          <Input
            id={searchId}
            type="search"
            value={text}
            autoComplete="off"
            maxLength={100}
            placeholder="Title, slug or game key"
            onChange={(event) => {
              setText(event.target.value);
            }}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={categoryId} className="text-body-sm font-semibold text-ink">
            Category
          </label>
          <Select
            id={categoryId}
            value={category}
            onChange={(event) => {
              setCategory(event.target.value);
            }}
          >
            <option value="">Every category</option>
            {categoryPathOptions(tree.data ?? []).map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </div>
      </div>
      {publishedOnly ? (
        <p className="text-meta text-mute">Only published games are listed.</p>
      ) : (
        <label className="flex items-center gap-2 text-body-sm">
          <input
            type="checkbox"
            className="size-4 shrink-0 accent-acc"
            checked={includeDrafts}
            onChange={(event) => {
              setIncludeDrafts(event.target.checked);
            }}
          />
          Include games that are not published
        </label>
      )}

      {search.isPending ? <p className="text-body-sm text-mute">Searching…</p> : null}
      {search.isError ? (
        <p role="alert" className="text-body-sm text-danger">
          The games could not load. Change the search to try again.
        </p>
      ) : null}
      {search.isSuccess && games.length === 0 ? (
        <p className="text-body-sm text-mute">No game matches.</p>
      ) : null}
      {games.length === 0 ? null : (
        <ul aria-label="Matching games" className="flex flex-col divide-y divide-line">
          {games.map((game) => {
            const isChosen = chosenIds.has(game.id);
            return (
              <li key={game.id}>
                <label className="flex items-center gap-3 py-2">
                  <input
                    type="checkbox"
                    className="size-4 shrink-0 accent-acc disabled:cursor-not-allowed"
                    checked={isChosen}
                    disabled={!isChosen && isFull}
                    onChange={(event) => {
                      toggle(game, event.target.checked);
                    }}
                  />
                  <GameIcon url={game.iconUrl} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-body-sm font-semibold text-ink">
                      {game.title}
                    </span>
                    <span className="truncate text-meta text-mute">
                      {game.primaryCategory?.name ?? 'No category'}
                    </span>
                  </span>
                  <StatusBadge kind="game" status={game.status} />
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {(search.data?.meta.total ?? 0) > games.length ? (
        <p className="text-meta text-mute">
          Showing the first {SHOWN_GAME_MATCHES} games. Search or pick a category to find others.
        </p>
      ) : null}

      <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-2 border-t border-line bg-surf pt-4">
        <p aria-live="polite" className="mr-auto text-body-sm text-mute">
          {chosen.length} of at most {limit} chosen.
          {isFull ? ' Untick a game to choose another.' : ''}
        </p>
        <DialogClose asChild>
          <Button type="button" variant="soft">
            Cancel
          </Button>
        </DialogClose>
        <Button
          type="button"
          variant="accent"
          onClick={() => {
            onPick(chosen);
          }}
        >
          {pickLabel}
        </Button>
      </div>
    </div>
  );
}

export function GamePickerDialog({
  open,
  onOpenChange,
  title,
  selected,
  limit,
  onPick,
  returnFocusTo,
  publishedOnly,
  pickLabel,
}: GamePickerDialogProps): JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={title}
        className="max-w-3xl"
        onCloseAutoFocus={(event) => {
          if (returnFocusTo?.current) {
            event.preventDefault();
            returnFocusTo.current.focus();
          }
        }}
      >
        {/* Radix mounts this only while open: each opening starts from the list as it is now. */}
        <PickerBody
          selected={selected}
          limit={limit}
          publishedOnly={publishedOnly}
          pickLabel={pickLabel}
          onPick={(games) => {
            onPick(games);
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
