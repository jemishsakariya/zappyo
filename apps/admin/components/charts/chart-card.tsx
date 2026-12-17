'use client';

import type { UseQueryResult } from '@tanstack/react-query';
import dynamic from 'next/dynamic';
import { useId, useState, type JSX } from 'react';

import { Button, Skeleton } from '@zappyo/ui';

import { LoadErrorState } from '@/components/feedback/load-error-state';
import { LoadingRegion } from '@/components/feedback/skeletons';

import {
  chartPoints,
  chartSummary,
  defaultValueText,
  hasChartData,
  type ChartCategory,
  type ChartSeries,
} from './chart-data';
import type { ChartKind } from './chart-view';

/** Recharts loads only when a chart is drawn, and only in the browser (conventions.md section 8). */
const ChartView = dynamic(() => import('./chart-view').then((module) => module.ChartView), {
  ssr: false,
  loading: () => <Skeleton className="h-64 w-full rounded-md" />,
});

/** The words a chart without numbers shows (ui-ux.md section 10). */
export const NO_DATA_TEXT = 'No data for this period';

type ChartCardProps<Data, Row> = {
  title: string;
  /** One line under the title: what the numbers mean. */
  description?: string | undefined;
  kind: ChartKind;
  /** The query the card waits for, from the feature's hook. */
  query: UseQueryResult<Data>;
  /** The rows to draw, from the loaded data. */
  rowsOf: (data: Data) => readonly Row[];
  category: ChartCategory<Row>;
  series: readonly ChartSeries<Row>[];
  /** How a value reads in the table, the tooltip and the summary. */
  format?: ((value: number) => string) | undefined;
  /** Used in the loading and error texts: "the daily numbers". */
  subject: string;
  /** Where the numbers come from, shown under the chart ("Zappyo analytics"). */
  source?: string | undefined;
};

/**
 * The same numbers as a table: visible with "View as table" (in a scroll region the keyboard reaches),
 * otherwise only for screen readers.
 */
function ChartTable<Row>({
  caption,
  rows,
  category,
  series,
  format,
  isVisible,
}: {
  caption: string;
  rows: readonly Row[];
  category: ChartCategory<Row>;
  series: readonly ChartSeries<Row>[];
  format: (value: number) => string;
  isVisible: boolean;
}): JSX.Element {
  // The visible table can scroll, so it is a named region keyboard users can reach and scroll (axe
  // scrollable-region-focusable). Hidden, it is only read by screen readers and takes no tab stop.
  const scrollRegion = isVisible
    ? { role: 'region', 'aria-label': `${caption}, as a table`, tabIndex: 0 }
    : {};
  return (
    <div className={isVisible ? 'relative max-h-96 overflow-auto' : 'sr-only'} {...scrollRegion}>
      <table className="w-full text-body-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="text-meta text-mute">
            <th scope="col" className="py-1 text-start font-semibold">
              {category.label}
            </th>
            {series.map((item) => (
              <th key={item.key} scope="col" className="py-1 text-end font-semibold">
                {item.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const name = category.of(row);
            return (
              <tr key={name} className="border-t border-line">
                <th scope="row" className="py-1.5 text-start font-normal">
                  {name}
                </th>
                {series.map((item) => {
                  const value = item.value(row);
                  return (
                    <td key={item.key} className="py-1.5 text-end tabular-nums">
                      {value === null ? '—' : format(value)}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * One chart with its title and the four states (P7-AD-01; kyp/adminpanel/ui-ux.md section 10): a skeleton
 * while loading, the error with Try again, "No data for this period" when every value is zero, and the
 * chart. "View as table" swaps the chart for a table of the same numbers; the table and a short summary are
 * always in the page for screen readers, as the drawing itself is hidden from them.
 */
export function ChartCard<Data, Row>({
  title,
  description,
  kind,
  query,
  rowsOf,
  category,
  series,
  format = defaultValueText,
  subject,
  source,
}: ChartCardProps<Data, Row>): JSX.Element {
  const titleId = useId();
  const [asTable, setAsTable] = useState(false);
  const rows = query.data === undefined ? [] : rowsOf(query.data);
  const isReady = !query.isPending && !query.isError && query.data !== undefined;
  const hasData = isReady && hasChartData(rows, series);

  let body: JSX.Element;
  if (query.isPending) {
    body = (
      <LoadingRegion label={`Loading ${subject}`}>
        <Skeleton className="h-64 w-full rounded-md" />
      </LoadingRegion>
    );
  } else if (query.isError || query.data === undefined) {
    body = (
      <LoadErrorState subject={subject} error={query.error} onRetry={() => void query.refetch()} />
    );
  } else if (!hasData) {
    body = (
      <p className="flex h-32 items-center justify-center rounded-md bg-surf2 text-body-sm text-mute">
        {NO_DATA_TEXT}
      </p>
    );
  } else {
    body = (
      <>
        {asTable ? null : (
          <ChartView
            kind={kind}
            points={chartPoints(rows, category, series)}
            series={series}
            format={format}
          />
        )}
        <ChartTable
          caption={title}
          rows={rows}
          category={category}
          series={series}
          format={format}
          isVisible={asTable}
        />
        <div className="sr-only" data-testid="chart-summary">
          {chartSummary(rows, category, series, format).map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      </>
    );
  }

  return (
    <section
      aria-labelledby={titleId}
      className="flex min-w-0 flex-col gap-3 rounded-lg border border-line bg-surf p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id={titleId} className="text-title-small">
            {title}
          </h2>
          {description === undefined ? null : <p className="text-meta text-mute">{description}</p>}
        </div>
        {hasData ? (
          <Button
            type="button"
            size="sm"
            aria-pressed={asTable}
            onClick={() => {
              setAsTable((current) => !current);
            }}
          >
            {asTable ? 'View as chart' : 'View as table'}
          </Button>
        ) : null}
      </div>
      {body}
      {source === undefined ? null : <p className="text-meta text-mute">{source}</p>}
    </section>
  );
}
