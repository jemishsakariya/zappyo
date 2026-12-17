import type { JSX } from 'react';

import { cn } from '@zappyo/ui';

import { changeText } from './chart-data';

type StatCardProps = {
  label: string;
  /** The number as text, already formatted ("1,234", "2.4 s"). */
  value: string;
  /** What the number counts, in plain words: the metric's definition. */
  definition?: string | undefined;
  /** The same number for the period before, for the change line; omitted when there is none. */
  comparison?: { current: number; previous: number | null; periodText: string } | undefined;
  /** The daily values, for the small trend line. */
  trend?: readonly number[] | undefined;
};

const TREND_WIDTH = 96;
const TREND_HEIGHT = 24;

/** A small line of the daily values: decoration only, the number above says it all. */
function TrendLine({ values }: { values: readonly number[] }): JSX.Element | null {
  if (values.length < 2) {
    return null;
  }
  const highest = Math.max(...values);
  const lowest = Math.min(...values);
  const span = highest - lowest || 1;
  const step = TREND_WIDTH / (values.length - 1);
  const points = values
    .map((value, index) => {
      const x = index * step;
      const y = TREND_HEIGHT - ((value - lowest) / span) * TREND_HEIGHT;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${String(TREND_WIDTH)} ${String(TREND_HEIGHT)}`}
      className="h-6 w-24 overflow-visible"
      preserveAspectRatio="none"
    >
      <polyline points={points} fill="none" stroke="var(--acc)" strokeWidth={1.5} />
    </svg>
  );
}

/**
 * One number with its label (P7-AD-01; kyp/adminpanel/ui-ux.md section 10): a big value, its definition,
 * the change against the period before when there is an honest one, and a small trend line.
 */
export function StatCard({
  label,
  value,
  definition,
  comparison,
  trend,
}: StatCardProps): JSX.Element {
  const change =
    comparison === undefined ? null : changeText(comparison.current, comparison.previous);
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-line bg-surf p-4">
      <dt className="text-meta text-mute">{label}</dt>
      <dd className="flex flex-wrap items-end justify-between gap-2">
        <span className="text-h3 font-semibold tabular-nums">{value}</span>
        {trend === undefined ? null : <TrendLine values={trend} />}
      </dd>
      {change === null || comparison === undefined ? null : (
        <dd
          className={cn(
            'text-meta',
            change.startsWith('+') ? 'text-success' : '',
            change.startsWith('−') ? 'text-danger' : '',
          )}
        >
          {change} on the {comparison.periodText}
        </dd>
      )}
      {definition === undefined ? null : <dd className="text-meta text-mute">{definition}</dd>}
    </div>
  );
}
