'use client';

import {
  DEVICE_CLASSES,
  GAME_TYPES,
  TRAFFIC_SOURCES,
  type AnalyticsReportQuery,
} from '@zappyo/validation';
import { X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useId, useRef, useState, type JSX, type ReactNode } from 'react';

import { Button, Field, Input, Select, cn } from '@zappyo/ui';

import { PageHeader } from '@/components/layout/page-header';
import { useCategoryTreeChoices } from '@/components/pickers/catalogue.queries';
import { categoryPathOptions } from '@/components/pickers/catalogue';
import { DateRangePicker } from '@/components/pickers/date-range-picker';
import { GamePickerDialog } from '@/components/pickers/game-picker';
import { useCan } from '@/hooks/use-can';
import { useUrlDateRange, type UrlDateRange } from '@/hooks/use-url-date-range';
import { useUrlTableState, type UrlTableState } from '@/hooks/use-url-table-state';
import { GAME_TYPE_LABELS } from '@/lib/game-type-labels';
import { routes, type AnalyticsReport } from '@/lib/routes';

import { useAnalyticsGame } from '../api/analytics.queries';
import { ANALYTICS_SOURCE, DEVICE_LABELS, TRAFFIC_SOURCE_LABELS } from '../lib/analytics-format';
import { AnalyticsFiltersSchema, reportQuery, type AnalyticsFilters } from '../lib/analytics-query';

/** The reports of the sub-navigation, in order (`null`: the overview). */
const REPORTS: ReadonlyArray<{ report: AnalyticsReport | null; label: string }> = [
  { report: null, label: 'Overview' },
  { report: 'games', label: 'Games' },
  { report: 'errors', label: 'Load errors' },
  { report: 'categories', label: 'Categories' },
  { report: 'search', label: 'Search' },
  { report: 'devices', label: 'Devices' },
  { report: 'traffic-sources', label: 'Traffic sources' },
];

/** What a report screen reads from the URL: the range, the filters and the query they make. */
export type AnalyticsState = {
  dates: UrlDateRange;
  filters: UrlTableState<AnalyticsFilters>;
  query: AnalyticsReportQuery;
};

/** The range and the filters in the URL, shared by every report screen. */
export function useAnalyticsState(): AnalyticsState {
  const dates = useUrlDateRange();
  const filters = useUrlTableState(AnalyticsFiltersSchema);
  return { dates, filters, query: reportQuery(dates.range, filters.params) };
}

/** The address of a report with the same range and filters (but not another table's page or sort). */
function reportHref(report: AnalyticsReport | null, search: string): string {
  const next = new URLSearchParams(search);
  for (const key of ['page', 'pageSize', 'sort', 'open']) {
    next.delete(key);
  }
  const path = report === null ? routes.analytics() : routes.analyticsReport(report);
  const query = next.toString();
  return query === '' ? path : `${path}?${query}`;
}

/** The sub-navigation of the analytics reports, keeping the range and the filters. */
function AnalyticsNav({ current }: { current: AnalyticsReport | null }): JSX.Element {
  const search = useSearchParams().toString();
  return (
    <nav aria-label="Analytics reports" className="border-b border-line">
      <ul className="-mb-px flex flex-wrap gap-1">
        {REPORTS.map(({ report, label }) => {
          const isCurrent = report === current;
          return (
            <li key={label}>
              <Link
                href={reportHref(report, search)}
                aria-current={isCurrent ? 'page' : undefined}
                className={cn(
                  'inline-flex h-10 items-center border-b-2 px-3 text-body-sm font-medium',
                  isCurrent
                    ? 'border-acc text-ink'
                    : 'border-transparent text-mute hover:border-line hover:text-ink',
                )}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** The chosen game's name (read from its report) with a button that removes the filter. */
function GameFilterChip({ gameId, state }: { gameId: string; state: AnalyticsState }): JSX.Element {
  const game = useAnalyticsGame(gameId, state.dates.range);
  let name = 'Loading the game…';
  if (game.isError) {
    name = 'A game that no longer exists';
  } else if (game.data !== undefined) {
    name = game.data.game.title;
  }
  return (
    <span className="inline-flex h-10 items-center gap-1 rounded-pill bg-surf2 ps-3 text-body-sm">
      <span>Game: {name}</span>
      <Button
        type="button"
        size="sm"
        aria-label="Remove the game filter"
        onClick={() => {
          state.filters.setFilter('gameId', null);
        }}
      >
        <X aria-hidden="true" className="size-4" />
      </Button>
    </span>
  );
}

/** "Choose a game": the game picker, for one game. */
function GameFilterButton({ state }: { state: AnalyticsState }): JSX.Element {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  return (
    <>
      <Button
        type="button"
        onClick={(event) => {
          opener.current = event.currentTarget;
          setOpen(true);
        }}
      >
        Choose a game
      </Button>
      <GamePickerDialog
        open={open}
        onOpenChange={setOpen}
        title="Show one game"
        selected={[]}
        limit={1}
        pickLabel="Show this game"
        returnFocusTo={opener}
        onPick={(games) => {
          const [game] = games;
          if (game !== undefined) {
            state.filters.setFilter('gameId', game.id);
          }
        }}
      />
    </>
  );
}

/** A select over a closed list, with "All" while the filter is not set. */
function FilterSelect({
  label,
  allLabel,
  value,
  options,
  onChange,
}: {
  label: string;
  allLabel: string;
  value: string | undefined;
  options: ReadonlyArray<{ value: string; label: string }>;
  onChange: (value: string | null) => void;
}): JSX.Element {
  const id = useId();
  return (
    <Field htmlFor={id} label={label}>
      <Select
        id={id}
        value={value ?? ''}
        onChange={(event) => {
          onChange(event.target.value === '' ? null : event.target.value);
        }}
      >
        <option value="">{allLabel}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
    </Field>
  );
}

/** The country filter: a two-letter code, applied once it is one (or cleared when empty). */
function CountryFilter({ state }: { state: AnalyticsState }): JSX.Element {
  const id = useId();
  const applied = state.filters.params.country ?? '';
  const [draft, setDraft] = useState(applied);
  const [shown, setShown] = useState(applied);
  if (shown !== applied) {
    setShown(applied);
    setDraft(applied);
  }
  return (
    <Field htmlFor={id} label="Country" hint="Two letters, such as GB.">
      <Input
        id={id}
        value={draft}
        maxLength={7}
        className="w-28"
        autoComplete="off"
        onChange={(event) => {
          const text = event.target.value.toUpperCase();
          setDraft(text);
          if (text === '' || /^[A-Z]{2}$/.test(text)) {
            setShown(text);
            state.filters.setFilter('country', text === '' ? null : text);
          }
        }}
      />
    </Field>
  );
}

/** The category filter, by each category's path; asked for only by admins who may read the catalogue. */
function CategoryFilter({ state }: { state: AnalyticsState }): JSX.Element | null {
  const categories = useCategoryTreeChoices();
  if (categories.data === undefined) {
    return null;
  }
  return (
    <FilterSelect
      label="Category"
      allLabel="All categories"
      value={state.filters.params.categoryId}
      options={categoryPathOptions(categories.data)}
      onChange={(value) => {
        state.filters.setFilter('categoryId', value);
      }}
    />
  );
}

/** The filters of analytics.md section 7, each kept in the URL. */
function FilterFields({ state }: { state: AnalyticsState }): JSX.Element {
  const mayReadCatalogue = useCan('games.view');
  const { params } = state.filters;
  const set = (key: keyof AnalyticsFilters) => (value: string | null) => {
    state.filters.setFilter(key, value);
  };
  return (
    <fieldset className="flex flex-wrap items-end gap-4">
      <legend className="sr-only">Report filters</legend>
      {mayReadCatalogue && params.gameId === undefined ? <GameFilterButton state={state} /> : null}
      {params.gameId === undefined ? null : <GameFilterChip gameId={params.gameId} state={state} />}
      {mayReadCatalogue ? <CategoryFilter state={state} /> : null}
      <FilterSelect
        label="Game type"
        allLabel="All game types"
        value={params.gameType}
        options={GAME_TYPES.map((type) => ({ value: type, label: GAME_TYPE_LABELS[type] }))}
        onChange={set('gameType')}
      />
      <FilterSelect
        label="Device"
        allLabel="All devices"
        value={params.device}
        options={DEVICE_CLASSES.map((device) => ({ value: device, label: DEVICE_LABELS[device] }))}
        onChange={set('device')}
      />
      <FilterSelect
        label="Traffic source"
        allLabel="All sources"
        value={params.trafficSource}
        options={TRAFFIC_SOURCES.map((source) => ({
          value: source,
          label: TRAFFIC_SOURCE_LABELS[source],
        }))}
        onChange={set('trafficSource')}
      />
      <CountryFilter state={state} />
      {state.filters.isFiltered ? (
        <Button
          type="button"
          onClick={() => {
            state.filters.clearFilters();
          }}
        >
          Clear filters
        </Button>
      ) : null}
    </fieldset>
  );
}

/** Which report a path is, for the sub-navigation's mark. */
function reportOfPath(pathname: string): AnalyticsReport | null {
  const segment = pathname.split('/')[2];
  const found = REPORTS.find((item) => item.report !== null && item.report === segment);
  return found?.report ?? null;
}

/**
 * The frame of every analytics report (P7-AD-03, P7-AD-04): the page header, the reports' sub-navigation,
 * the date range and, unless the report has none, the filters, all in the URL.
 */
export function AnalyticsFrame({
  title,
  description,
  state,
  withFilters = true,
  children,
}: {
  title: string;
  description: string;
  state: AnalyticsState;
  /** The search report has no filters but the range: searches belong to no game. */
  withFilters?: boolean | undefined;
  children: ReactNode;
}): JSX.Element {
  const pathname = usePathname();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={title} description={description} />
      <AnalyticsNav current={reportOfPath(pathname)} />
      <div className="flex flex-col gap-4">
        <DateRangePicker state={state.dates} />
        {withFilters ? <FilterFields state={state} /> : null}
      </div>
      {children}
      <p className="text-meta text-mute">
        {ANALYTICS_SOURCE}: counted on this website, without cookies. Today’s numbers are brought up
        to date every hour; a day is final shortly after midnight (UTC).
      </p>
    </div>
  );
}
