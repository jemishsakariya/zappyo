/*
 * What a chart is drawn from (P7-AD-01; kyp/adminpanel/ui-ux.md section 10): rows, the category each row
 * is (a day, a device), and the series to draw. Pure functions, so the table, the summary for screen
 * readers and the chart always show the same numbers.
 */

/** One line or bar group of a chart. */
export type ChartSeries<Row> = {
  /** Unique within the chart; also the data key Recharts reads. */
  readonly key: string;
  /** The legend and table header: "Launch attempts". */
  readonly label: string;
  /** The row's value; `null` where there is none (a rate with nothing to divide by). */
  readonly value: (row: Row) => number | null;
};

/** The category axis: what each row is. */
export type ChartCategory<Row> = {
  /** The table's first header: "Day", "Device". */
  readonly label: string;
  /** The row's category as text: "2026-12-01", "Desktop". */
  readonly of: (row: Row) => string;
};

/** One point of the chart: the category under `category`, then one value per series key. */
export type ChartPoint = Readonly<Record<string, string | number | null>>;

/** The data key of the category in a `ChartPoint`. */
export const CATEGORY_KEY = 'category';

/**
 * The series colours, from the design tokens so both themes work (kyp/frontend/ui-ux-design-system.md
 * section 3). Series are also told apart by the legend and the table, never by colour alone.
 */
export const CHART_COLOURS = [
  'var(--acc)',
  'var(--info)',
  'var(--acc2)',
  'var(--success)',
  'var(--warning)',
  'var(--danger)',
] as const;

/** The colour of the series at `index`. */
export function seriesColour(index: number): string {
  return CHART_COLOURS[index % CHART_COLOURS.length] ?? 'var(--acc)';
}

/** The rows as points Recharts can draw. */
export function chartPoints<Row>(
  rows: readonly Row[],
  category: ChartCategory<Row>,
  series: readonly ChartSeries<Row>[],
): ChartPoint[] {
  return rows.map((row) => {
    const point: Record<string, string | number | null> = { [CATEGORY_KEY]: category.of(row) };
    for (const item of series) {
      point[item.key] = item.value(row);
    }
    return point;
  });
}

/**
 * True when there is something to draw: a series value other than zero. A range of days without events
 * has a row per day with zeros, which is "No data for this period", not a flat line.
 */
export function hasChartData<Row>(
  rows: readonly Row[],
  series: readonly ChartSeries<Row>[],
): boolean {
  return rows.some((row) =>
    series.some((item) => {
      const value = item.value(row);
      return value !== null && value !== 0;
    }),
  );
}

/** A number as the panel writes it: "1,234". */
export function defaultValueText(value: number): string {
  return value.toLocaleString('en-GB', { maximumFractionDigits: 1 });
}

/**
 * One sentence per series for screen readers: its highest and lowest value and where they are, so the
 * shape of the chart can be heard without reading the whole table.
 */
export function chartSummary<Row>(
  rows: readonly Row[],
  category: ChartCategory<Row>,
  series: readonly ChartSeries<Row>[],
  format: (value: number) => string = defaultValueText,
): string[] {
  return series.map((item) => {
    let highest: { value: number; at: string } | null = null;
    let lowest: { value: number; at: string } | null = null;
    for (const row of rows) {
      const value = item.value(row);
      if (value === null) {
        continue;
      }
      const at = category.of(row);
      if (highest === null || value > highest.value) {
        highest = { value, at };
      }
      if (lowest === null || value < lowest.value) {
        lowest = { value, at };
      }
    }
    if (highest === null || lowest === null) {
      return `${item.label}: no values.`;
    }
    return `${item.label}: highest ${format(highest.value)} (${highest.at}), lowest ${format(lowest.value)} (${lowest.at}).`;
  });
}

/**
 * The change from the previous period as text ("+12.5%", "−3.0%", "No change"), or `null` when there is
 * nothing honest to say: no previous number, or a previous zero (any rise from zero is not a percentage).
 */
export function changeText(current: number, previous: number | null): string | null {
  if (previous === null || previous === 0) {
    return null;
  }
  const change = (current - previous) / previous;
  if (change === 0) {
    return 'No change';
  }
  const text = Math.abs(change).toLocaleString('en-GB', {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return change > 0 ? `+${text}` : `−${text}`;
}
