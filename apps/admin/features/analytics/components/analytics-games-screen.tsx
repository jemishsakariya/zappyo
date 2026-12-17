'use client';

import { GAME_LOAD_FAILURE_REASONS, type AnalyticsGameRow } from '@zappyo/validation';
import { ChartNoAxesColumn } from 'lucide-react';
import Link from 'next/link';
import type { JSX } from 'react';

import { DataTable, type DataTableColumn } from '@/components/data-table';
import { useCan } from '@/hooks/use-can';
import { useUrlTableState } from '@/hooks/use-url-table-state';
import { routes } from '@/lib/routes';

import { useAnalyticsGames } from '../api/analytics.queries';
import { FAILURE_REASON_LABELS, countText } from '../lib/analytics-format';
import {
  AnalyticsErrorsUrlSchema,
  AnalyticsGamesUrlSchema,
  gamesQuery,
} from '../lib/analytics-query';

import { AnalyticsFrame, useAnalyticsState } from './analytics-frame';
import { metricColumns } from './report-parts';

/** The game's name: a link to its Analytics tab for an admin who may open the game editor. */
function gameColumn(mayOpenGames: boolean): DataTableColumn<AnalyticsGameRow> {
  return {
    id: 'title',
    header: 'Game',
    sortField: 'title',
    card: 'title',
    cell: (row) =>
      mayOpenGames ? (
        <Link href={routes.gameTab(row.game.id, 'analytics')}>{row.game.title}</Link>
      ) : (
        row.game.title
      ),
  };
}

/** Each failure reason with its count: "Took too long 3 · Game error 1". */
function reasonsText(row: AnalyticsGameRow): string {
  const parts = GAME_LOAD_FAILURE_REASONS.flatMap((reason) => {
    const count = row.failedLoadsByReason[reason] ?? 0;
    return count === 0 ? [] : [`${FAILURE_REASON_LABELS[reason]} ${countText(count)}`];
  });
  return parts.length === 0 ? 'None' : parts.join(' · ');
}

/**
 * `/analytics/games` (P7-AD-04): every game's numbers for the range and filters, sorted and paged by the
 * API. Rates are percentages with their counts in a tooltip.
 */
export function AnalyticsGamesScreen(): JSX.Element {
  const state = useAnalyticsState();
  const table = useUrlTableState(AnalyticsGamesUrlSchema);
  const games = useAnalyticsGames(gamesQuery(state.dates.range, table.params));
  const mayOpenGames = useCan('games.view');
  const columns: DataTableColumn<AnalyticsGameRow>[] = [
    gameColumn(mayOpenGames),
    ...metricColumns<AnalyticsGameRow>(
      [
        'launchAttempts',
        'successfulLoads',
        'failureRate',
        'averageLoadMs',
        'sessions',
        'averageSessionSeconds',
        'favoritesAdded',
        'likes',
        'pageViews',
        'estimatedVisitors',
      ],
      { sortable: true },
    ),
  ];
  return (
    <AnalyticsFrame
      title="Games"
      description="Each game’s launches, loads, sessions and ratings for these dates."
      state={state}
    >
      <DataTable
        label="Games"
        subject="the games report"
        columns={columns}
        query={games}
        state={table}
        getRowId={(row) => row.game.id}
        getRowLabel={(row) => row.game.title}
        emptyIcon={<ChartNoAxesColumn />}
        emptyTitle="No game activity in this period"
        emptyHint="Games appear here once players open them. Try a longer period."
      />
    </AnalyticsFrame>
  );
}

/**
 * `/analytics/errors` (P7-AD-04): the games whose loads fail most, with the reasons, from the same report
 * sorted by failure rate.
 */
export function AnalyticsErrorsScreen(): JSX.Element {
  const state = useAnalyticsState();
  const table = useUrlTableState(AnalyticsErrorsUrlSchema);
  const games = useAnalyticsGames(gamesQuery(state.dates.range, table.params));
  const mayOpenGames = useCan('games.view');
  const columns: DataTableColumn<AnalyticsGameRow>[] = [
    gameColumn(mayOpenGames),
    ...metricColumns<AnalyticsGameRow>(['failureRate', 'failedLoads', 'launchAttempts'], {
      sortable: true,
    }),
    { id: 'reasons', header: 'Reasons', cell: reasonsText },
    ...metricColumns<AnalyticsGameRow>(['averageLoadMs'], { sortable: true }),
  ];
  return (
    <AnalyticsFrame
      title="Load errors"
      description="The games that fail to load most often, and why: too slow, a frame that did not load, or an error in the game."
      state={state}
    >
      <DataTable
        label="Games by load errors"
        subject="the load errors report"
        columns={columns}
        query={games}
        state={table}
        getRowId={(row) => row.game.id}
        getRowLabel={(row) => row.game.title}
        emptyIcon={<ChartNoAxesColumn />}
        emptyTitle="No game activity in this period"
        emptyHint="Games appear here once players open them. Try a longer period."
      />
    </AnalyticsFrame>
  );
}
