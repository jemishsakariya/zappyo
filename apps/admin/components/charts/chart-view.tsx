'use client';

import type { JSX } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { CATEGORY_KEY, seriesColour, type ChartPoint } from './chart-data';

/*
 * The Recharts drawing (P7-AD-01). Loaded only by `ChartCard` through `next/dynamic`, so Recharts stays out
 * of the first bundle (kyp/adminpanel/conventions.md section 8). The drawing is hidden from screen
 * readers: the card's table (always in the page, visually hidden unless "View as table" is on) is the
 * accessible form of the same numbers.
 */

/** How a chart draws: change over time (line, area) or comparing things (bars, stacked bars). */
export type ChartKind = 'line' | 'area' | 'bar' | 'stacked-bar';

export type ChartViewProps = {
  kind: ChartKind;
  points: readonly ChartPoint[];
  series: readonly { key: string; label: string }[];
  format: (value: number) => string;
};

const AXIS_TICK = { fill: 'var(--mute)', fontSize: 12 };
const TOOLTIP_STYLE = {
  backgroundColor: 'var(--surf)',
  border: '1px solid var(--line)',
  borderRadius: 8,
  color: 'var(--ink)',
};

/** The tooltip's value text: the formatted number, or a dash where there is none. */
function tooltipValue(format: (value: number) => string) {
  return (value: unknown): string => (typeof value === 'number' ? format(value) : '—');
}

/** The axes, grid, tooltip and legend every kind shares. */
function chartFrame(format: (value: number) => string): JSX.Element[] {
  return [
    <CartesianGrid key="grid" stroke="var(--line)" strokeDasharray="3 3" vertical={false} />,
    <XAxis
      key="x"
      dataKey={CATEGORY_KEY}
      tick={AXIS_TICK}
      stroke="var(--line)"
      tickLine={false}
      minTickGap={16}
    />,
    <YAxis
      key="y"
      tick={AXIS_TICK}
      stroke="var(--line)"
      tickLine={false}
      width={56}
      tickFormatter={(value: number) => format(value)}
    />,
    <Tooltip
      key="tooltip"
      contentStyle={TOOLTIP_STYLE}
      labelStyle={{ color: 'var(--ink)' }}
      formatter={tooltipValue(format)}
    />,
    <Legend key="legend" wrapperStyle={{ color: 'var(--ink)', fontSize: 12 }} />,
  ];
}

/** The drawing itself, sized by its parent. */
function Drawing({ kind, points, series, format }: ChartViewProps): JSX.Element {
  const data = [...points];
  const frame = chartFrame(format);
  if (kind === 'bar' || kind === 'stacked-bar') {
    return (
      <BarChart data={data} accessibilityLayer={false}>
        {frame}
        {series.map((item, index) => (
          <Bar
            key={item.key}
            dataKey={item.key}
            name={item.label}
            fill={seriesColour(index)}
            radius={kind === 'bar' ? 4 : 0}
            isAnimationActive={false}
            {...(kind === 'stacked-bar' ? { stackId: 'stack' } : {})}
          />
        ))}
      </BarChart>
    );
  }
  if (kind === 'area') {
    return (
      <AreaChart data={data} accessibilityLayer={false}>
        {frame}
        {series.map((item, index) => (
          <Area
            key={item.key}
            dataKey={item.key}
            name={item.label}
            type="monotone"
            stroke={seriesColour(index)}
            fill={seriesColour(index)}
            fillOpacity={0.15}
            strokeWidth={2}
            isAnimationActive={false}
          />
        ))}
      </AreaChart>
    );
  }
  return (
    <LineChart data={data} accessibilityLayer={false}>
      {frame}
      {series.map((item, index) => (
        <Line
          key={item.key}
          dataKey={item.key}
          name={item.label}
          type="monotone"
          stroke={seriesColour(index)}
          strokeWidth={2}
          dot={false}
          isAnimationActive={false}
        />
      ))}
    </LineChart>
  );
}

/** A chart sized to its card. Without `ResizeObserver` (jsdom in component tests) nothing is drawn. */
export function ChartView(props: ChartViewProps): JSX.Element | null {
  if (typeof ResizeObserver === 'undefined') {
    return null;
  }
  return (
    <div aria-hidden="true" className="h-64 w-full" data-testid="chart-drawing">
      <ResponsiveContainer width="100%" height="100%">
        <Drawing {...props} />
      </ResponsiveContainer>
    </div>
  );
}
