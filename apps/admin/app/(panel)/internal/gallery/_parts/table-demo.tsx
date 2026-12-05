'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { PaginationQuerySchema } from '@zappyo/validation';
import { Gamepad2 } from 'lucide-react';
import Link from 'next/link';
import type { JSX } from 'react';
import { z } from 'zod';

import { DataTable, type DataTableColumn, type RowAction } from '@/components/data-table';
import { toast } from '@/components/feedback/toast-store';
import { StatusBadge } from '@/components/status-badge';
import { useUrlTableState } from '@/hooks/use-url-table-state';
import type { ListResult } from '@/services/api-client';

/*
 * A make-believe games list for the gallery: the real DataTable and URL state over 60 sample rows that a
 * pretend endpoint pages, sorts, filters and searches, as the API would.
 */

type SampleGame = {
  id: string;
  title: string;
  status: 'DRAFT' | 'IN_REVIEW' | 'PUBLISHED' | 'HIDDEN';
  plays: number;
  updatedAt: string;
};

const STATUSES = ['DRAFT', 'IN_REVIEW', 'PUBLISHED', 'HIDDEN'] as const;
const NAMES = ['Block Drop', 'Car Racing', 'Puzzle Garden', 'Space Run', 'Word Hunt', 'Tiny Chef'];

const SAMPLE_GAMES: SampleGame[] = Array.from({ length: 60 }, (_, index) => ({
  id: `sample-${String(index + 1)}`,
  title: `${NAMES[index % NAMES.length] ?? 'Game'} ${String(Math.floor(index / NAMES.length) + 1)}`,
  status: STATUSES[index % STATUSES.length] ?? 'DRAFT',
  plays: ((index * 7919) % 50_000) + 120,
  updatedAt: new Date(Date.UTC(2026, 11, 4, 10, 15) - index * 3_600_000).toISOString(),
}));

const SampleListQuerySchema = PaginationQuerySchema.extend({
  q: z.string().trim().min(1).max(100).optional(),
  sort: z
    .enum(['title', '-title', 'plays', '-plays', 'updatedAt', '-updatedAt'])
    .default('-updatedAt'),
  status: z.enum(STATUSES).optional(),
});
type SampleListQuery = z.output<typeof SampleListQuerySchema>;

const SORT_VALUES: Record<string, (game: SampleGame) => string | number> = {
  title: (game) => game.title,
  plays: (game) => game.plays,
  updatedAt: (game) => game.updatedAt,
};

function compare(sort: SampleListQuery['sort']): (a: SampleGame, b: SampleGame) => number {
  const valueOf = SORT_VALUES[sort.replace(/^-/, '')] ?? ((game: SampleGame) => game.updatedAt);
  const direction = sort.startsWith('-') ? -1 : 1;
  return (a, b) => {
    const first = valueOf(a);
    const second = valueOf(b);
    if (first === second) {
      return 0;
    }
    return first < second ? -direction : direction;
  };
}

/** What the list endpoint would answer, after a short wait. */
async function listSampleGames(params: SampleListQuery): Promise<ListResult<SampleGame>> {
  await new Promise((resolve) => setTimeout(resolve, 150));
  const matching = SAMPLE_GAMES.filter(
    (game) =>
      (params.status === undefined || game.status === params.status) &&
      (params.q === undefined || game.title.toLowerCase().includes(params.q.toLowerCase())),
  ).sort(compare(params.sort));
  const start = (params.page - 1) * params.pageSize;
  return {
    data: matching.slice(start, start + params.pageSize),
    meta: {
      page: params.page,
      pageSize: params.pageSize,
      total: matching.length,
      totalPages: Math.ceil(matching.length / params.pageSize),
    },
  };
}

const DATE_FORMAT = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'UTC',
});

const COLUMNS: DataTableColumn<SampleGame>[] = [
  {
    id: 'title',
    header: 'Title',
    sortField: 'title',
    card: 'title',
    cell: (game) => (
      <Link
        href={`/internal/gallery?game=${game.id}`}
        className="font-semibold text-ink no-underline hover:underline"
      >
        {game.title}
      </Link>
    ),
  },
  {
    id: 'status',
    header: 'Status',
    card: 'status',
    widthClass: 'w-36',
    cell: (game) => <StatusBadge kind="game" status={game.status} />,
  },
  {
    id: 'plays',
    header: 'Plays',
    sortField: 'plays',
    firstSort: 'desc',
    align: 'end',
    widthClass: 'w-28',
    cell: (game) => game.plays.toLocaleString('en-GB'),
  },
  {
    id: 'updatedAt',
    header: 'Updated',
    sortField: 'updatedAt',
    firstSort: 'desc',
    hideBelow: 'lg',
    widthClass: 'w-48',
    cell: (game) => (
      <time dateTime={game.updatedAt}>{DATE_FORMAT.format(new Date(game.updatedAt))}</time>
    ),
  },
];

function rowActions(game: SampleGame): RowAction[] {
  return [
    { label: 'Open', href: `/internal/gallery?game=${game.id}` },
    {
      label: 'Duplicate',
      onSelect: () => {
        toast.success(`${game.title} duplicated`);
      },
    },
    {
      label: 'Delete',
      destructive: true,
      confirm: {
        title: `Delete '${game.title}'?`,
        description: 'It moves to the Trash. You can restore it from there.',
        confirmLabel: 'Delete game',
      },
      onSelect: () => {
        toast.success(`${game.title} moved to Trash`);
      },
    },
  ];
}

/** The sample games table on the gallery. */
export function TableDemo(): JSX.Element {
  const state = useUrlTableState(SampleListQuerySchema);
  const query = useQuery({
    queryKey: ['gallery', 'sample-games', state.params],
    queryFn: () => listSampleGames(state.params),
    placeholderData: keepPreviousData,
  });

  return (
    <DataTable
      label="Sample games"
      subject="the sample games"
      columns={COLUMNS}
      query={query}
      state={state}
      getRowId={(game) => game.id}
      getRowLabel={(game) => game.title}
      searchLabel="Search sample games"
      filters={[
        {
          key: 'status',
          label: 'Status',
          options: [
            { value: 'DRAFT', label: 'Draft' },
            { value: 'IN_REVIEW', label: 'In review' },
            { value: 'PUBLISHED', label: 'Published' },
            { value: 'HIDDEN', label: 'Hidden' },
          ],
        },
      ]}
      rowActions={rowActions}
      bulkActions={[
        {
          label: 'Publish',
          onAction: (games) => {
            toast.success(`${String(games.length)} games published`);
          },
        },
        {
          label: 'Delete',
          destructive: true,
          confirm: (games) => ({
            title: `Delete ${String(games.length)} games?`,
            description: 'They move to the Trash.',
            confirmLabel: 'Delete games',
          }),
          onAction: (games) => {
            toast.success(`${String(games.length)} games moved to Trash`);
          },
        },
      ]}
      emptyIcon={<Gamepad2 />}
      emptyTitle="No games yet"
      emptyHint="Add the first game to start the catalogue."
    />
  );
}
