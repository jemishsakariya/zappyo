'use client';

import { ListGamesQuerySchema, type AdminGameListItem } from '@zappyo/validation';
import { ArrowLeft, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRef, type JSX } from 'react';

import { Button } from '@zappyo/ui';

import { DataTable, type RowAction } from '@/components/data-table';
import { toast } from '@/components/feedback/toast-store';
import { PageHeader } from '@/components/layout/page-header';
import { useUrlTableState } from '@/hooks/use-url-table-state';
import { routes } from '@/lib/routes';

import { useDeleteGameForever, useGames, useRestoreGame } from '../api/games.queries';
import { BIN_TOASTS, deleteForeverConfirm } from '../lib/game-bin';
import { BIN_COLUMNS } from './games.columns';

/**
 * `/games/trash` (kyp/adminpanel/screens.md): the games in the bin, searched, sorted and paged by the API.
 * Each one can be opened (read only), restored as it was, or deleted forever after typing its title. The
 * page needs `games.delete`, so every action here is allowed.
 */
export function GamesBinScreen(): JSX.Element {
  const heading = useRef<HTMLHeadingElement>(null);
  const state = useUrlTableState(ListGamesQuerySchema);
  const query = useGames({ ...state.params, deleted: 'only' });
  const restore = useRestoreGame();
  const deleteForever = useDeleteGameForever();

  function rowActions(game: AdminGameListItem): RowAction[] {
    return [
      { label: 'Open', href: routes.game(game.id) },
      {
        label: 'Restore',
        onSelect: async () => {
          await restore.mutateAsync(game.id);
          toast.success(BIN_TOASTS.restored(game.title));
        },
      },
      {
        label: 'Delete forever',
        destructive: true,
        confirm: deleteForeverConfirm(game.title),
        onSelect: async () => {
          await deleteForever.mutateAsync(game.id);
          toast.success(BIN_TOASTS.deletedForever(game.title));
        },
      },
    ];
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Bin"
        headingRef={heading}
        description="Games moved to the bin. Restore one to bring it back as it was, or delete it forever."
        actions={
          <Button asChild variant="soft">
            <Link href={routes.games()}>
              <ArrowLeft aria-hidden="true" />
              Back to the games
            </Link>
          </Button>
        }
      />
      <DataTable
        label="Games in the bin"
        subject="the games in the bin"
        columns={BIN_COLUMNS}
        query={query}
        state={state}
        getRowId={(game) => game.id}
        getRowLabel={(game) => game.title}
        searchLabel="Search by title, slug or game key"
        rowActions={rowActions}
        fallbackFocusTo={heading}
        emptyIcon={<Trash2 />}
        emptyTitle="The bin is empty"
        emptyHint="Games moved to the bin wait here until they are restored or deleted forever."
      />
    </div>
  );
}
