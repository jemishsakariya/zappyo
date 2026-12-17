import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { JSX } from 'react';
import { describe, expect, it } from 'vitest';

import { createQueryClient } from '@/services/query-client';
import { attributeOf, textOf } from '@/test/dom-text';

import { ChartCard, NO_DATA_TEXT } from './chart-card';
import {
  changeText,
  chartPoints,
  chartSummary,
  hasChartData,
  type ChartSeries,
} from './chart-data';
import { StatCard } from './stat-card';

type Day = { date: string; launches: number; loads: number | null };

const DAYS: Day[] = [
  { date: '2026-12-01', launches: 4, loads: 3 },
  { date: '2026-12-02', launches: 10, loads: null },
  { date: '2026-12-03', launches: 1, loads: 1 },
];

const SERIES: readonly ChartSeries<Day>[] = [
  { key: 'launches', label: 'Launch attempts', value: (day) => day.launches },
  { key: 'loads', label: 'Successful loads', value: (day) => day.loads },
];
const CATEGORY = { label: 'Day', of: (day: Day) => day.date };

/** A card over a query that answers `load()`. */
function Card({ load }: { load: () => Promise<Day[]> }): JSX.Element {
  const query = useQuery({ queryKey: ['days'], queryFn: load, retry: false });
  return (
    <ChartCard
      title="Launches by day"
      kind="line"
      query={query}
      rowsOf={(days) => days}
      category={CATEGORY}
      series={SERIES}
      subject="the launches"
      source="Zappyo analytics"
    />
  );
}

function renderCard(load: () => Promise<Day[]>): ReturnType<typeof userEvent.setup> {
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Card load={load} />
    </QueryClientProvider>,
  );
  return user;
}

describe('the chart data', () => {
  it('makes points, a summary per series and an honest change', () => {
    expect(chartPoints(DAYS, CATEGORY, SERIES)[1]).toEqual({
      category: '2026-12-02',
      launches: 10,
      loads: null,
    });
    expect(chartSummary(DAYS, CATEGORY, SERIES)).toEqual([
      'Launch attempts: highest 10 (2026-12-02), lowest 1 (2026-12-03).',
      'Successful loads: highest 3 (2026-12-01), lowest 1 (2026-12-03).',
    ]);
    expect(hasChartData([{ date: 'x', launches: 0, loads: null }], SERIES)).toBe(false);
    expect(changeText(120, 100)).toBe('+20.0%');
    expect(changeText(75, 100)).toBe('−25.0%');
    expect(changeText(5, 5)).toBe('No change');
    expect(changeText(5, 0)).toBeNull();
    expect(changeText(5, null)).toBeNull();
  });
});

describe('the chart card', () => {
  it('shows a loading state, then the summary and the table for screen readers', async () => {
    const user = renderCard(() => Promise.resolve(DAYS));
    expect(textOf(screen.getByRole('status'))).toBe('Loading the launches');
    const summary = await screen.findByTestId('chart-summary');
    expect(textOf(summary)).toContain('Launch attempts: highest 10 (2026-12-02)');
    const table = screen.getByRole('table', { name: 'Launches by day' });
    expect(attributeOf(table.parentElement, 'class')).toBe('sr-only');
    // Hidden, it takes no tab stop.
    expect(attributeOf(table.parentElement, 'tabindex')).toBeNull();
    const row = within(table).getByRole('row', { name: /2026-12-02/ });
    expect(textOf(row)).toBe('2026-12-0210—');
    expect(textOf(screen.getByText('Zappyo analytics'))).toBe('Zappyo analytics');

    const toggle = screen.getByRole('button', { name: 'View as table' });
    expect(attributeOf(toggle, 'aria-pressed')).toBe('false');
    await user.click(toggle);
    expect(attributeOf(screen.getByRole('button', { name: 'View as chart' }), 'aria-pressed')).toBe(
      'true',
    );
    const visible = screen.getByRole('table', { name: 'Launches by day' });
    expect(attributeOf(visible.parentElement, 'class')).not.toBe('sr-only');
    expect(within(visible).getAllByRole('row')).toHaveLength(4);
    // The visible table scrolls in a named region the keyboard reaches.
    const region = screen.getByRole('region', { name: 'Launches by day, as a table' });
    expect(region).toBe(visible.parentElement);
    expect(attributeOf(region, 'tabindex')).toBe('0');
  });

  it('says there is no data for a period of zeros, with no table toggle', async () => {
    renderCard(() => Promise.resolve([{ date: '2026-12-01', launches: 0, loads: 0 }]));
    expect(await screen.findByText(NO_DATA_TEXT)).toBeDefined();
    expect(screen.queryByRole('button', { name: 'View as table' })).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('shows the error with Try again', async () => {
    renderCard(() => Promise.reject(new Error('down')));
    expect(await screen.findByText('We could not load the launches')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeDefined();
  });
});

describe('the stat card', () => {
  it('shows the value, its definition and the change on the period before', () => {
    render(
      <dl>
        <StatCard
          label="Launch attempts"
          value="1,200"
          definition="The player started loading a game."
          comparison={{ current: 1200, previous: 1000, periodText: 'previous 30 days' }}
          trend={[1, 4, 2]}
        />
      </dl>,
    );
    expect(textOf(screen.getByText('+20.0% on the previous 30 days'))).toBe(
      '+20.0% on the previous 30 days',
    );
    expect(screen.getByText('The player started loading a game.')).toBeDefined();
    expect(screen.getByText('1,200')).toBeDefined();
  });
});
