'use client';

import type { AnalyticsDay } from '@zappyo/validation';
import Link from 'next/link';
import type { JSX } from 'react';

import { Skeleton } from '@zappyo/ui';

import { ChartCard, StatCard, type ChartSeries } from '@/components/charts';
import { LoadErrorState } from '@/components/feedback/load-error-state';
import { LoadingRegion } from '@/components/feedback/skeletons';
import { DateRangePicker } from '@/components/pickers/date-range-picker';
import { useUrlDateRange } from '@/hooks/use-url-date-range';
import { routes } from '@/lib/routes';

import { useAnalyticsGame } from '../api/analytics.queries';
import {
  ANALYTICS_SOURCE,
  METRIC_DEFINITIONS,
  countText,
  durationText,
  loadTimeText,
  percentText,
  successCountsText,
  successRate,
} from '../lib/analytics-format';

const LOAD_SERIES: readonly ChartSeries<AnalyticsDay>[] = [
  { key: 'launchAttempts', label: 'Launch attempts', value: (day) => day.launchAttempts },
  { key: 'successfulLoads', label: 'Successful loads', value: (day) => day.successfulLoads },
  { key: 'failedLoads', label: 'Failed loads', value: (day) => day.failedLoads },
];

/**
 * The game editor's Analytics tab (P7-AD-05): this game's launches, loads, load time and sessions for the
 * range in the URL, the same numbers as the reports filtered to the game, with a link to them.
 */
export function GameAnalyticsTab({ gameId }: { gameId: string }): JSX.Element {
  const dates = useUrlDateRange();
  const report = useAnalyticsGame(gameId, dates.range);
  const fullReport = `${routes.analytics()}?${new URLSearchParams({ gameId, ...dates.range }).toString()}`;

  let totals: JSX.Element;
  if (report.isPending) {
    totals = (
      <LoadingRegion label="Loading the game’s numbers">
        <Skeleton className="h-28 rounded-lg" />
      </LoadingRegion>
    );
  } else if (report.isError) {
    totals = (
      <LoadErrorState
        subject="the game’s numbers"
        error={report.error}
        onRetry={() => void report.refetch()}
        titleLevel={2}
      />
    );
  } else {
    const { totals: numbers } = report.data;
    totals = (
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard
          label="Launch attempts"
          value={countText(numbers.launchAttempts)}
          definition={METRIC_DEFINITIONS.launchAttempts}
          trend={report.data.days.map((day) => day.launchAttempts)}
        />
        <StatCard
          label="Successful loads"
          value={`${countText(numbers.successfulLoads)} (${percentText(successRate(numbers))})`}
          definition={`${successCountsText(numbers)}. ${METRIC_DEFINITIONS.successfulLoads}`}
        />
        <StatCard
          label="Failed loads"
          value={`${countText(numbers.failedLoads)} (${percentText(numbers.failureRate)})`}
          definition={METRIC_DEFINITIONS.failedLoads}
        />
        <StatCard
          label="Average load time"
          value={loadTimeText(numbers.averageLoadMs)}
          definition={METRIC_DEFINITIONS.averageLoadMs}
        />
        <StatCard
          label="Sessions"
          value={countText(numbers.sessions)}
          definition={METRIC_DEFINITIONS.sessions}
        />
        <StatCard
          label="Average session"
          value={durationText(numbers.averageSessionSeconds)}
          definition={METRIC_DEFINITIONS.averageSessionSeconds}
        />
      </dl>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <DateRangePicker state={dates} />
        <Link href={fullReport}>Open the full report for this game</Link>
      </div>
      {totals}
      <ChartCard
        title="Loads by day"
        kind="line"
        query={report}
        rowsOf={(data) => data.days}
        category={{ label: 'Day', of: (day) => day.date }}
        series={LOAD_SERIES}
        subject="the loads by day"
        source={ANALYTICS_SOURCE}
      />
    </div>
  );
}
