'use client';

import type { AnalyticsMetrics, AnalyticsOverview, AnalyticsReportQuery } from '@zappyo/validation';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { JSX } from 'react';

import { Skeleton } from '@zappyo/ui';

import { ChartCard, StatCard, type ChartSeries } from '@/components/charts';
import { LoadErrorState } from '@/components/feedback/load-error-state';
import { LoadingRegion } from '@/components/feedback/skeletons';
import { modeLabel, modeOf } from '@/lib/date-range';
import { routes } from '@/lib/routes';

import {
  useAnalyticsCategories,
  useAnalyticsDevices,
  useAnalyticsGames,
  useAnalyticsOverview,
  useAnalyticsTrafficSources,
} from '../api/analytics.queries';
import {
  ANALYTICS_SOURCE,
  DEVICE_LABELS,
  METRIC_DEFINITIONS,
  TRAFFIC_SOURCE_LABELS,
  countText,
  durationText,
  loadTimeText,
  percentText,
} from '../lib/analytics-format';
import { previousRange } from '../lib/analytics-query';

import { AnalyticsFrame, useAnalyticsState } from './analytics-frame';
import { MetricsTable, ReportBody } from './report-parts';

type Totals = AnalyticsOverview['totals'];
type Day = AnalyticsOverview['days'][number];

/** One stat card's number: its value as text and, where it can be compared, the raw number. */
type StatSpec = {
  label: string;
  definition: string;
  text: (totals: Totals) => string;
  value: (totals: Totals) => number | null;
  trend?: (day: Day) => number;
};

const STATS: readonly StatSpec[] = [
  {
    label: 'Page views',
    definition: METRIC_DEFINITIONS.pageViews,
    text: (totals) => countText(totals.pageViews),
    value: (totals) => totals.pageViews,
    trend: (day) => day.pageViews,
  },
  {
    label: 'Visitors (estimated)',
    definition: METRIC_DEFINITIONS.estimatedVisitors,
    text: (totals) => countText(totals.estimatedVisitors),
    value: (totals) => totals.estimatedVisitors,
    trend: (day) => day.estimatedVisitors,
  },
  {
    label: 'Player loads',
    definition: METRIC_DEFINITIONS.playerLoads,
    text: (totals) => countText(totals.playerLoads),
    value: (totals) => totals.playerLoads,
  },
  {
    label: 'Launch attempts',
    definition: METRIC_DEFINITIONS.launchAttempts,
    text: (totals) => countText(totals.launchAttempts),
    value: (totals) => totals.launchAttempts,
    trend: (day) => day.launchAttempts,
  },
  {
    label: 'Successful loads',
    definition: METRIC_DEFINITIONS.successfulLoads,
    text: (totals) => countText(totals.successfulLoads),
    value: (totals) => totals.successfulLoads,
  },
  {
    label: 'Failed loads',
    definition: METRIC_DEFINITIONS.failedLoads,
    text: (totals) => `${countText(totals.failedLoads)} (${percentText(totals.failureRate)})`,
    value: (totals) => totals.failedLoads,
  },
  {
    label: 'Average load time',
    definition: METRIC_DEFINITIONS.averageLoadMs,
    text: (totals) => loadTimeText(totals.averageLoadMs),
    value: (totals) => totals.averageLoadMs,
  },
  {
    label: 'Sessions',
    definition: METRIC_DEFINITIONS.sessions,
    text: (totals) => countText(totals.sessions),
    value: (totals) => totals.sessions,
    trend: (day) => day.sessions,
  },
  {
    label: 'Average session',
    definition: METRIC_DEFINITIONS.averageSessionSeconds,
    text: (totals) => durationText(totals.averageSessionSeconds),
    value: (totals) => totals.averageSessionSeconds,
  },
  {
    label: 'Game starts (Game SDK)',
    definition: METRIC_DEFINITIONS.gameStarts,
    text: (totals) => countText(totals.gameStarts),
    value: (totals) => totals.gameStarts,
  },
  {
    label: 'Favourites added',
    definition: METRIC_DEFINITIONS.favoritesAdded,
    text: (totals) => countText(totals.favoritesAdded),
    value: (totals) => totals.favoritesAdded,
  },
  {
    label: 'Ratings',
    definition: METRIC_DEFINITIONS.ratings,
    text: (totals) =>
      `${countText(totals.likes + totals.dislikes)} (${countText(totals.likes)} likes)`,
    value: (totals) => totals.likes + totals.dislikes,
  },
  {
    label: 'Searches',
    definition: METRIC_DEFINITIONS.searches,
    text: (totals) => (totals.searches === null ? '—' : countText(totals.searches)),
    value: (totals) => totals.searches,
  },
];

/** The stat cards: every total with its definition and the change on the period before. */
function OverviewStats({
  query,
  periodText,
}: {
  query: AnalyticsReportQuery;
  periodText: string;
}): JSX.Element {
  const current = useAnalyticsOverview(query);
  const previous = useAnalyticsOverview({ ...query, ...previousRange(query) });
  if (current.isPending) {
    return (
      <LoadingRegion label="Loading the totals">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {STATS.map((stat) => (
            <Skeleton key={stat.label} className="h-28 rounded-lg" />
          ))}
        </div>
      </LoadingRegion>
    );
  }
  if (current.isError) {
    return (
      <LoadErrorState
        subject="the totals"
        error={current.error}
        onRetry={() => void current.refetch()}
        titleLevel={2}
      />
    );
  }
  const { totals, days } = current.data;
  const before = previous.data?.totals;
  return (
    <section aria-labelledby="overview-totals" className="flex flex-col gap-3">
      <h2 id="overview-totals" className="text-title-small">
        Totals
      </h2>
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {STATS.map((stat) => {
          const value = stat.value(totals);
          const comparison =
            value === null || before === undefined
              ? undefined
              : { current: value, previous: stat.value(before), periodText };
          return (
            <StatCard
              key={stat.label}
              label={stat.label}
              value={stat.text(totals)}
              definition={stat.definition}
              comparison={comparison}
              trend={stat.trend === undefined ? undefined : days.map(stat.trend)}
            />
          );
        })}
      </dl>
    </section>
  );
}

const LOAD_SERIES: readonly ChartSeries<Day>[] = [
  { key: 'launchAttempts', label: 'Launch attempts', value: (day) => day.launchAttempts },
  { key: 'successfulLoads', label: 'Successful loads', value: (day) => day.successfulLoads },
  { key: 'failedLoads', label: 'Failed loads', value: (day) => day.failedLoads },
];

const VISIT_SERIES: readonly ChartSeries<Day>[] = [
  { key: 'pageViews', label: 'Page views', value: (day) => day.pageViews },
  {
    key: 'estimatedVisitors',
    label: 'Visitors (estimated)',
    value: (day) => day.estimatedVisitors,
  },
];

/** Launch attempts and page views of a breakdown row. */
function breakdownSeries<Row extends AnalyticsMetrics>(): readonly ChartSeries<Row>[] {
  return [
    { key: 'pageViews', label: 'Page views', value: (row) => row.pageViews },
    { key: 'launchAttempts', label: 'Launch attempts', value: (row) => row.launchAttempts },
  ];
}

/** How many categories the overview's chart shows. */
const TOP_CATEGORIES = 8;
/** How many games the overview's table shows. */
const TOP_GAMES = 5;

/** The busiest games, with a link to the whole games report. */
function TopGames({ query }: { query: AnalyticsReportQuery }): JSX.Element {
  const search = useSearchParams().toString();
  const games = useAnalyticsGames({
    ...query,
    page: 1,
    pageSize: TOP_GAMES,
    sort: '-launchAttempts',
  });
  return (
    <section aria-labelledby="top-games" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="top-games" className="text-title-small">
          Top games
        </h2>
        <Link href={`${routes.analyticsReport('games')}${search === '' ? '' : `?${search}`}`}>
          Every game
        </Link>
      </div>
      <ReportBody
        query={games}
        subject="the top games"
        render={(page) => (
          <MetricsTable
            caption="Top games by launch attempts"
            rows={page.data}
            labelHeader="Game"
            labelOf={(row) => row.game.title}
            keyOf={(row) => row.game.id}
            columns={['launchAttempts', 'successfulLoads', 'failureRate', 'sessions']}
            emptyText="No game was launched in this period."
          />
        )}
      />
    </section>
  );
}

/**
 * `/analytics` (P7-AD-03): the site's own numbers for the range and filters in the URL: totals with their
 * definitions and the change on the period before, loads and visits by day, the top games and
 * categories, devices and traffic sources. Every card follows every filter.
 */
export function AnalyticsOverviewScreen(): JSX.Element {
  const state = useAnalyticsState();
  const { query } = state;
  const overview = useAnalyticsOverview(query);
  const categories = useAnalyticsCategories(query);
  const devices = useAnalyticsDevices(query);
  const traffic = useAnalyticsTrafficSources(query);
  const mode = modeOf(state.dates.range, state.dates.now);
  const periodText = mode === 'custom' ? 'period before' : `previous ${String(mode)} days`;

  return (
    <AnalyticsFrame
      title="Analytics"
      description={`How the website is used: ${modeLabel(mode).toLowerCase()}. A player load is the player appearing on a game page, a launch attempt is pressing Play, and a session is real gameplay.`}
      state={state}
    >
      <OverviewStats query={query} periodText={periodText} />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <ChartCard
          title="Game loads by day"
          description="Launch attempts and how they ended."
          kind="line"
          query={overview}
          rowsOf={(data) => data.days}
          category={{ label: 'Day', of: (day) => day.date }}
          series={LOAD_SERIES}
          subject="the game loads by day"
          source={ANALYTICS_SOURCE}
        />
        <ChartCard
          title="Visits by day"
          description="Visitors are estimated: one browser tab on one day."
          kind="area"
          query={overview}
          rowsOf={(data) => data.days}
          category={{ label: 'Day', of: (day) => day.date }}
          series={VISIT_SERIES}
          subject="the visits by day"
          source={ANALYTICS_SOURCE}
        />
        <ChartCard
          title="Devices"
          kind="bar"
          query={devices}
          rowsOf={(data) => data.rows}
          category={{ label: 'Device', of: (row) => DEVICE_LABELS[row.device] }}
          series={breakdownSeries()}
          subject="the devices"
          source={ANALYTICS_SOURCE}
        />
        <ChartCard
          title="Traffic sources"
          description="Where visits came from: the page a browser tab arrived on."
          kind="bar"
          query={traffic}
          rowsOf={(data) => data.rows}
          category={{ label: 'Source', of: (row) => TRAFFIC_SOURCE_LABELS[row.trafficSource] }}
          series={breakdownSeries()}
          subject="the traffic sources"
          source={ANALYTICS_SOURCE}
        />
        <ChartCard
          title="Top categories"
          description={`The ${String(TOP_CATEGORIES)} categories with the most launch attempts.`}
          kind="bar"
          query={categories}
          rowsOf={(data) =>
            [...data.rows]
              .sort((first, second) => second.launchAttempts - first.launchAttempts)
              .slice(0, TOP_CATEGORIES)
          }
          category={{ label: 'Category', of: (row) => row.category.name }}
          series={[
            {
              key: 'categoryViews',
              label: 'Category page views',
              value: (row) => row.categoryViews,
            },
            { key: 'launchAttempts', label: 'Launch attempts', value: (row) => row.launchAttempts },
          ]}
          subject="the top categories"
          source={ANALYTICS_SOURCE}
        />
      </div>
      <TopGames query={query} />
    </AnalyticsFrame>
  );
}
