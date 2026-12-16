'use client';

import {
  BUILD_STATUSES,
  GAME_STATUSES,
  GAME_TYPES,
  ListGamesQuerySchema,
  type AdminGameListItem,
} from '@zappyo/validation';
import { ArrowLeft, Gamepad2, ListOrdered, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type JSX } from 'react';

import { Button } from '@zappyo/ui';

import {
  DataTable,
  type BulkAction,
  type DataTableFilter,
  type RowAction,
} from '@/components/data-table';
import { toast } from '@/components/feedback/toast-store';
import { PageHeader } from '@/components/layout/page-header';
import { categoryPathOptions } from '@/components/pickers/catalogue';
import { useAdminSession } from '@/components/providers/session-provider';
import { STATUS_LOOKS } from '@/components/status-badge';
import { useCan } from '@/hooks/use-can';
import { useUrlTableState } from '@/hooks/use-url-table-state';
import { can } from '@/lib/permissions';
import { routes } from '@/lib/routes';

import {
  useBulkGames,
  useDuplicateGame,
  useGameCategories,
  useGames,
  useSetFeatured,
} from '../api/games.queries';
import { useMoveToBin } from '../hooks/use-move-to-bin';
import {
  GAME_BULK_ACTIONS,
  SET_CATEGORY_LABEL,
  bulkOutcome,
  outcomeText,
  type BulkOutcome,
} from '../lib/bulk-actions';
import { FEATURE_NEEDS_PUBLISHED, featuredToast, mayFeature } from '../lib/featuring';
import { BIN_TOASTS, moveToBinConfirm } from '../lib/game-bin';
import { GAME_TYPE_LABELS } from '../lib/game-labels';
import { BulkResultsDialog } from './bulk-results-dialog';
import { GameOrderEditor } from './game-order-editor';
import { SetCategoryDialog } from './set-category-dialog';
import { GAME_COLUMNS } from './games.columns';

const STATUS_FILTER: DataTableFilter = {
  key: 'status',
  label: 'Status',
  options: GAME_STATUSES.map((status) => ({
    value: status,
    label: STATUS_LOOKS.game[status].label,
  })),
};

const TYPE_FILTER: DataTableFilter = {
  key: 'gameType',
  label: 'Type',
  options: GAME_TYPES.map((type) => ({ value: type, label: GAME_TYPE_LABELS[type] })),
};

const FEATURED_FILTER: DataTableFilter = {
  key: 'featured',
  label: 'Featured',
  options: [
    { value: 'true', label: 'Featured' },
    { value: 'false', label: 'Not featured' },
  ],
};

const BUILD_FILTER: DataTableFilter = {
  key: 'buildStatus',
  label: 'Newest build',
  options: BUILD_STATUSES.map((status) => ({
    value: status,
    label: STATUS_LOOKS.build[status].label,
  })),
};

/** External games whose daily address check failed `EXTERNAL_CHECK_ALERT_AFTER` days in a row (P6-AD-10). */
const EXTERNAL_CHECK_FILTER: DataTableFilter = {
  key: 'externalCheckFailing',
  label: 'Address check',
  options: [
    { value: 'true', label: 'Address failing' },
    { value: 'false', label: 'Address not failing' },
  ],
};

/** Set category, open: the games chosen and what to do once its dialog closes. */
type CategoryRequest = {
  games: readonly AdminGameListItem[];
  trigger: HTMLElement | null;
  finish: (outcome: BulkOutcome | null) => void;
};

/** The link to the create form, in the page header and in the empty state. */
function NewGameLink({ size }: { size?: 'lg' }): JSX.Element {
  return (
    <Button asChild variant="accent" size={size}>
      <Link href={routes.newGame()}>
        <Plus aria-hidden="true" />
        New game
      </Link>
    </Button>
  );
}

/**
 * Each game's row menu: open it in the editor; Feature or Unfeature (`games.edit`; a game that is not
 * published says why it cannot be featured); Duplicate (`games.create`) opens the new draft; Move to bin
 * (`games.delete`) asks first and offers Undo in its toast.
 */
function useRowActions(): (game: AdminGameListItem) => RowAction[] {
  const { permissions } = useAdminSession();
  const router = useRouter();
  const duplicate = useDuplicateGame();
  const moveToBin = useMoveToBin();
  const setFeatured = useSetFeatured();
  return (game) => {
    const actions: RowAction[] = [{ label: 'Open', href: routes.game(game.id) }];
    if (can(permissions, 'games.edit')) {
      const isFeatured = !game.isFeatured;
      actions.push({
        label: game.isFeatured ? 'Unfeature' : 'Feature',
        onSelect: async () => {
          if (isFeatured && !mayFeature(game)) {
            toast.error(null, FEATURE_NEEDS_PUBLISHED);
            return;
          }
          await setFeatured.mutateAsync({ gameId: game.id, isFeatured, updatedAt: game.updatedAt });
          toast.success(featuredToast(game.title, isFeatured));
        },
      });
    }
    if (can(permissions, 'games.create')) {
      actions.push({
        label: 'Duplicate',
        onSelect: async () => {
          const copy = await duplicate.mutateAsync(game.id);
          toast.success(BIN_TOASTS.duplicated(copy.title));
          router.push(routes.game(copy.id));
        },
      });
    }
    if (can(permissions, 'games.delete')) {
      actions.push({
        label: 'Move to bin',
        destructive: true,
        confirm: moveToBinConfirm(game.title),
        onSelect: () => moveToBin(game),
      });
    }
    return actions;
  };
}

/**
 * The game table: filtered by status, type, category, featured and newest build, searched, sorted and paged by the
 * API with its state in the URL. Selected games can be published, hidden, archived or deleted at once, as
 * far as the admin may; a refused game is listed with its reason.
 */
function GamesTable({
  headingRef,
  mayCreate,
}: {
  headingRef: { current: HTMLElement | null };
  mayCreate: boolean;
}): JSX.Element {
  const state = useUrlTableState(ListGamesQuerySchema);
  const query = useGames(state.params);
  const categories = useGameCategories();
  const { permissions } = useAdminSession();
  const bulk = useBulkGames();
  const rowActions = useRowActions();
  const [outcome, setOutcome] = useState<BulkOutcome | null>(null);
  const [categoryRequest, setCategoryRequest] = useState<CategoryRequest | null>(null);

  /** All done is a toast; a refused game opens the results dialog with its reason. */
  function showOutcome(done: BulkOutcome): void {
    if (done.failures.length === 0) {
      toast.success(outcomeText(done));
    } else {
      setOutcome(done);
    }
  }

  const filters: DataTableFilter[] = [STATUS_FILTER, TYPE_FILTER];
  if (categories.isSuccess) {
    filters.push({
      key: 'categoryId',
      label: 'Category',
      options: categoryPathOptions(categories.data),
    });
  }
  filters.push(FEATURED_FILTER, BUILD_FILTER, EXTERNAL_CHECK_FILTER);

  const bulkActions: BulkAction<AdminGameListItem>[] = GAME_BULK_ACTIONS.filter((spec) =>
    can(permissions, spec.permission),
  ).map((spec) => ({
    label: spec.label,
    destructive: spec.destructive,
    confirm: (rows) => spec.confirm(rows.length),
    onAction: async (rows) => {
      const results = await bulk.mutateAsync({
        action: spec.action,
        gameIds: rows.map((game) => game.id),
      });
      showOutcome(bulkOutcome(spec, rows, results));
    },
  }));
  if (can(permissions, 'games.edit')) {
    bulkActions.push({
      label: SET_CATEGORY_LABEL,
      onAction: (rows) =>
        new Promise<boolean>((resolve) => {
          const trigger =
            document.activeElement instanceof HTMLElement ? document.activeElement : null;
          setCategoryRequest({
            games: rows,
            trigger,
            finish: (done) => {
              setCategoryRequest(null);
              if (done !== null) {
                showOutcome(done);
              }
              resolve(done !== null);
            },
          });
        }),
    });
  }

  return (
    <>
      <DataTable
        label="Games"
        subject="the games"
        columns={GAME_COLUMNS}
        query={query}
        state={state}
        getRowId={(game) => game.id}
        getRowLabel={(game) => game.title}
        searchLabel="Search by title, slug or game key"
        filters={filters}
        rowActions={rowActions}
        bulkActions={bulkActions}
        fallbackFocusTo={headingRef}
        emptyIcon={<Gamepad2 />}
        emptyTitle="No games yet"
        emptyHint="Games you create appear here, with their builds and where each one stands."
        emptyAction={mayCreate ? <NewGameLink size="lg" /> : undefined}
      />
      {categoryRequest === null ? null : (
        <SetCategoryDialog
          games={categoryRequest.games}
          trigger={categoryRequest.trigger}
          focusAfter={headingRef}
          onFinish={categoryRequest.finish}
        />
      )}
      {outcome === null ? null : (
        <BulkResultsDialog
          outcome={outcome}
          focusAfter={headingRef}
          onClose={() => {
            setOutcome(null);
          }}
        />
      )}
    </>
  );
}

/**
 * `/games` (kyp/adminpanel/screens.md): the game table, and for an admin who may edit games, the manual
 * order the website lists them in.
 */
export function GamesScreen(): JSX.Element {
  const mayOrder = useCan('games.edit');
  const mayCreate = useCan('games.create');
  const mayDelete = useCan('games.delete');
  const [ordering, setOrdering] = useState(false);
  // Gets focus when the row or the bulk bar that had it is gone.
  const heading = useRef<HTMLHeadingElement>(null);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={ordering ? 'Game order' : 'Games'}
        headingRef={heading}
        description={
          ordering
            ? 'Drag a game, or use its buttons, to change where the website lists it. Each move saves at once.'
            : 'Every game, with its builds and where it stands. Select games to change many at once.'
        }
        actions={
          <>
            {mayOrder ? (
              <Button
                variant="soft"
                onClick={() => {
                  setOrdering(!ordering);
                  heading.current?.focus();
                }}
              >
                {ordering ? <ArrowLeft aria-hidden="true" /> : <ListOrdered aria-hidden="true" />}
                {ordering ? 'Back to the table' : 'Change the order'}
              </Button>
            ) : null}
            {mayDelete && !ordering ? (
              <Button asChild variant="soft">
                <Link href={routes.gamesBin()}>
                  <Trash2 aria-hidden="true" />
                  Bin
                </Link>
              </Button>
            ) : null}
            {mayCreate && !ordering ? <NewGameLink /> : null}
          </>
        }
      />
      {ordering ? <GameOrderEditor /> : <GamesTable headingRef={heading} mayCreate={mayCreate} />}
    </div>
  );
}
