'use client';

import type { AnalyticsMetrics, AnalyticsSearchTerm } from '@zappyo/validation';
import type { JSX } from 'react';

import { ChartCard, type ChartSeries } from '@/components/charts';

import {
  useAnalyticsCategories,
  useAnalyticsDevices,
  useAnalyticsSearchQueries,
  useAnalyticsTrafficSources,
} from '../api/analytics.queries';
import {
  ANALYTICS_SOURCE,
  DEVICE_LABELS,
  TRAFFIC_SOURCE_LABELS,
  countText,
} from '../lib/analytics-format';

import { AnalyticsFrame, useAnalyticsState } from './analytics-frame';
import { MetricsTable, ReportBody, type MetricColumnId } from './report-parts';

/** The numbers each breakdown table shows. */
const BREAKDOWN_COLUMNS: readonly MetricColumnId[] = [
  'pageViews',
  'estimatedVisitors',
  'launchAttempts',
  'successfulLoads',
  'failureRate',
  'averageLoadMs',
  'sessions',
  'averageSessionSeconds',
];

function visitSeries<Row extends AnalyticsMetrics>(): readonly ChartSeries<Row>[] {
  return [
    { key: 'pageViews', label: 'Page views', value: (row) => row.pageViews },
    {
      key: 'estimatedVisitors',
      label: 'Visitors (estimated)',
      value: (row) => row.estimatedVisitors,
    },
    { key: 'launchAttempts', label: 'Launch attempts', value: (row) => row.launchAttempts },
  ];
}

/** `/analytics/categories` (P7-AD-04): each category's page views and its games' numbers. */
export function AnalyticsCategoriesScreen(): JSX.Element {
  const state = useAnalyticsState();
  const categories = useAnalyticsCategories(state.query);
  return (
    <AnalyticsFrame
      title="Categories"
      description="Each category’s own page views and the numbers of its games added up. A game in two categories counts in both."
      state={state}
    >
      <ChartCard
        title="Page views and launches by category"
        kind="bar"
        query={categories}
        rowsOf={(data) => data.rows}
        category={{ label: 'Category', of: (row) => row.category.name }}
        series={[
          { key: 'categoryViews', label: 'Category page views', value: (row) => row.categoryViews },
          { key: 'launchAttempts', label: 'Launch attempts', value: (row) => row.launchAttempts },
        ]}
        subject="the categories chart"
        source={ANALYTICS_SOURCE}
      />
      <ReportBody
        query={categories}
        subject="the categories report"
        render={(data) => (
          <MetricsTable
            caption="Categories"
            rows={data.rows}
            labelHeader="Category"
            labelOf={(row) => `${row.category.name} (${countText(row.categoryViews)} page views)`}
            keyOf={(row) => row.category.id}
            columns={[
              'launchAttempts',
              'successfulLoads',
              'failureRate',
              'sessions',
              'favoritesAdded',
            ]}
            emptyText="No category had activity in this period."
          />
        )}
      />
    </AnalyticsFrame>
  );
}

/** `/analytics/devices` (P7-AD-04): one row per device class. */
export function AnalyticsDevicesScreen(): JSX.Element {
  const state = useAnalyticsState();
  const devices = useAnalyticsDevices(state.query);
  return (
    <AnalyticsFrame
      title="Devices"
      description="Desktop, phone and tablet, as the visitor’s browser describes itself."
      state={state}
    >
      <ChartCard
        title="Visits and launches by device"
        kind="bar"
        query={devices}
        rowsOf={(data) => data.rows}
        category={{ label: 'Device', of: (row) => DEVICE_LABELS[row.device] }}
        series={visitSeries()}
        subject="the devices chart"
        source={ANALYTICS_SOURCE}
      />
      <ReportBody
        query={devices}
        subject="the devices report"
        render={(data) => (
          <MetricsTable
            caption="Devices"
            rows={data.rows}
            labelHeader="Device"
            labelOf={(row) => DEVICE_LABELS[row.device]}
            keyOf={(row) => row.device}
            columns={BREAKDOWN_COLUMNS}
            emptyText="No visits in this period."
          />
        )}
      />
    </AnalyticsFrame>
  );
}

/** `/analytics/traffic-sources` (P7-AD-04): one row per traffic source. */
export function AnalyticsTrafficSourcesScreen(): JSX.Element {
  const state = useAnalyticsState();
  const traffic = useAnalyticsTrafficSources(state.query);
  return (
    <AnalyticsFrame
      title="Traffic sources"
      description="Where visits came from: a campaign link first, then search engines and social sites, then any other website; no referrer is Direct."
      state={state}
    >
      <ChartCard
        title="Visits and launches by source"
        kind="bar"
        query={traffic}
        rowsOf={(data) => data.rows}
        category={{ label: 'Source', of: (row) => TRAFFIC_SOURCE_LABELS[row.trafficSource] }}
        series={visitSeries()}
        subject="the traffic sources chart"
        source={ANALYTICS_SOURCE}
      />
      <ReportBody
        query={traffic}
        subject="the traffic sources report"
        render={(data) => (
          <MetricsTable
            caption="Traffic sources"
            rows={data.rows}
            labelHeader="Source"
            labelOf={(row) => TRAFFIC_SOURCE_LABELS[row.trafficSource]}
            keyOf={(row) => row.trafficSource}
            columns={BREAKDOWN_COLUMNS}
            emptyText="No visits in this period."
          />
        )}
      />
    </AnalyticsFrame>
  );
}

/** One list of search terms with their counts. */
function TermsTable({
  caption,
  terms,
  emptyText,
}: {
  caption: string;
  terms: readonly AnalyticsSearchTerm[];
  emptyText: string;
}): JSX.Element {
  if (terms.length === 0) {
    return <p className="rounded-md bg-surf2 p-4 text-body-sm text-mute">{emptyText}</p>;
  }
  return (
    <div className="relative overflow-x-auto rounded-lg border border-line">
      <table className="w-full text-body-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="text-meta text-mute">
            <th scope="col" className="px-3 py-2 text-start font-semibold">
              Search
            </th>
            <th scope="col" className="px-3 py-2 text-end font-semibold">
              Times searched
            </th>
            <th scope="col" className="px-3 py-2 text-end font-semibold">
              With no results
            </th>
          </tr>
        </thead>
        <tbody>
          {terms.map((term) => (
            <tr key={term.query} className="border-t border-line">
              {/* Visitors typed these words: plain text, never HTML. */}
              <th scope="row" className="px-3 py-2 text-start font-normal break-all">
                {term.query}
              </th>
              <td className="px-3 py-2 text-end tabular-nums">{countText(term.searches)}</td>
              <td className="px-3 py-2 text-end tabular-nums">
                {countText(term.zeroResultSearches)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * `/analytics/search` (P7-AD-04): the most searched terms and those that found nothing. Searches belong to
 * no game, so only the dates apply.
 */
export function AnalyticsSearchScreen(): JSX.Element {
  const state = useAnalyticsState();
  const search = useAnalyticsSearchQueries({ ...state.dates.range, limit: 50 });
  return (
    <AnalyticsFrame
      title="Search"
      description="What visitors searched for on the website. Searches belong to no game, so only the dates apply here."
      state={state}
      withFilters={false}
    >
      <ReportBody
        query={search}
        subject="the search report"
        render={(data) => (
          <div className="flex flex-col gap-6">
            <p className="text-body">
              <span className="font-semibold tabular-nums">{countText(data.totalSearches)}</span>{' '}
              searches in this period.
            </p>
            <section aria-labelledby="top-terms" className="flex flex-col gap-3">
              <h2 id="top-terms" className="text-title-small">
                Most searched
              </h2>
              <TermsTable
                caption="Most searched"
                terms={data.topTerms}
                emptyText="Nobody searched in this period."
              />
            </section>
            <section aria-labelledby="zero-terms" className="flex flex-col gap-3">
              <h2 id="zero-terms" className="text-title-small">
                Searches that found nothing
              </h2>
              <TermsTable
                caption="Searches that found nothing"
                terms={data.zeroResultTerms}
                emptyText="Every search found something in this period."
              />
            </section>
          </div>
        )}
      />
    </AnalyticsFrame>
  );
}
