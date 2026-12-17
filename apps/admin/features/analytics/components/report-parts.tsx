'use client';

import type { UseQueryResult } from '@tanstack/react-query';
import type { AnalyticsMetrics } from '@zappyo/validation';
import type { JSX, ReactNode } from 'react';

import type { DataTableColumn } from '@/components/data-table';
import { LoadErrorState } from '@/components/feedback/load-error-state';
import { LoadingRegion, TableSkeleton } from '@/components/feedback/skeletons';

import {
  countText,
  durationText,
  failureCountsText,
  loadTimeText,
  percentText,
} from '../lib/analytics-format';

/** The numbers a report table can show, by id. */
export type MetricColumnId =
  | 'pageViews'
  | 'estimatedVisitors'
  | 'launchAttempts'
  | 'successfulLoads'
  | 'failedLoads'
  | 'failureRate'
  | 'averageLoadMs'
  | 'sessions'
  | 'averageSessionSeconds'
  | 'favoritesAdded'
  | 'likes';

/** A rate as a percentage, with the counts behind it in a tooltip and for screen readers. */
export function FailureRate({ metrics }: { metrics: AnalyticsMetrics }): JSX.Element {
  const counts = failureCountsText(metrics);
  return (
    <span title={counts}>
      {percentText(metrics.failureRate)}
      <span className="sr-only"> ({counts})</span>
    </span>
  );
}

const METRIC_COLUMN_SPECS: Record<
  MetricColumnId,
  { header: string; cell: (metrics: AnalyticsMetrics) => ReactNode; sortable: boolean }
> = {
  pageViews: { header: 'Page views', cell: (row) => countText(row.pageViews), sortable: true },
  estimatedVisitors: {
    header: 'Visitors (estimated)',
    cell: (row) => countText(row.estimatedVisitors),
    sortable: true,
  },
  launchAttempts: {
    header: 'Launch attempts',
    cell: (row) => countText(row.launchAttempts),
    sortable: true,
  },
  successfulLoads: {
    header: 'Successful loads',
    cell: (row) => countText(row.successfulLoads),
    sortable: true,
  },
  failedLoads: {
    header: 'Failed loads',
    cell: (row) => countText(row.failedLoads),
    sortable: true,
  },
  failureRate: {
    header: 'Failure rate',
    cell: (row) => <FailureRate metrics={row} />,
    sortable: true,
  },
  averageLoadMs: {
    header: 'Average load time',
    cell: (row) => loadTimeText(row.averageLoadMs),
    sortable: true,
  },
  sessions: { header: 'Sessions', cell: (row) => countText(row.sessions), sortable: true },
  averageSessionSeconds: {
    header: 'Average session',
    cell: (row) => durationText(row.averageSessionSeconds),
    sortable: false,
  },
  favoritesAdded: {
    header: 'Favourites added',
    cell: (row) => countText(row.favoritesAdded),
    sortable: true,
  },
  likes: { header: 'Likes', cell: (row) => countText(row.likes), sortable: true },
};

/**
 * The table columns of the numbers named, right-aligned; `sortable` makes the ones the per-game report can
 * sort by sortable on the server (`ANALYTICS_GAME_SORT_FIELDS`).
 */
export function metricColumns<Row extends AnalyticsMetrics>(
  ids: readonly MetricColumnId[],
  { sortable = false }: { sortable?: boolean } = {},
): DataTableColumn<Row>[] {
  return ids.map((id) => {
    const spec = METRIC_COLUMN_SPECS[id];
    const column: DataTableColumn<Row> = {
      id,
      header: spec.header,
      cell: (row) => spec.cell(row),
      align: 'end',
      firstSort: 'desc',
    };
    if (sortable && spec.sortable) {
      column.sortField = id;
    }
    return column;
  });
}

/** A whole report's states: a table-shaped skeleton, the error with Try again, then `render`. */
export function ReportBody<Data>({
  query,
  subject,
  render,
}: {
  query: UseQueryResult<Data>;
  subject: string;
  render: (data: Data) => JSX.Element;
}): JSX.Element {
  if (query.isPending) {
    return (
      <LoadingRegion label={`Loading ${subject}`}>
        <TableSkeleton rows={5} columns={5} />
      </LoadingRegion>
    );
  }
  if (query.isError) {
    return (
      <LoadErrorState
        subject={subject}
        error={query.error}
        onRetry={() => void query.refetch()}
        titleLevel={2}
      />
    );
  }
  return render(query.data);
}

/**
 * A small report table that is not paged (a breakdown with a few rows): a label column, then the numbers
 * named. `emptyText` shows instead when there are no rows.
 */
export function MetricsTable<Row extends AnalyticsMetrics>({
  caption,
  rows,
  labelHeader,
  labelOf,
  keyOf,
  columns,
  emptyText,
}: {
  caption: string;
  rows: readonly Row[];
  labelHeader: string;
  labelOf: (row: Row) => ReactNode;
  keyOf: (row: Row) => string;
  columns: readonly MetricColumnId[];
  emptyText: string;
}): JSX.Element {
  if (rows.length === 0) {
    return <p className="rounded-md bg-surf2 p-4 text-body-sm text-mute">{emptyText}</p>;
  }
  const specs = metricColumns<Row>(columns);
  // `relative` keeps the cells' screen-reader text (absolutely placed) inside the scrolling box; without
  // it, that text pushed the whole page sideways on a phone.
  return (
    <div className="relative overflow-x-auto rounded-lg border border-line">
      <table className="w-full text-body-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="text-meta text-mute">
            <th scope="col" className="px-3 py-2 text-start font-semibold">
              {labelHeader}
            </th>
            {specs.map((column) => (
              <th key={column.id} scope="col" className="px-3 py-2 text-end font-semibold">
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={keyOf(row)} className="border-t border-line">
              <th scope="row" className="px-3 py-2 text-start font-normal">
                {labelOf(row)}
              </th>
              {specs.map((column) => (
                <td key={column.id} className="px-3 py-2 text-end tabular-nums">
                  {column.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
