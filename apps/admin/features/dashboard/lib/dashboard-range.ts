import { DASHBOARD_DEFAULT_RANGE_DAYS } from '@zappyo/validation';

/**
 * The dashboard's range (P7-AD-02): a few presets, kept in the address as `?days=28`. The default, the last
 * 7 days, leaves the address clean. The shared `DateRangePicker` (P7-AD-01) can replace this select later.
 */
export const DASHBOARD_RANGE_PRESETS = [DASHBOARD_DEFAULT_RANGE_DAYS, 28, 90] as const;
export type DashboardRangePreset = (typeof DASHBOARD_RANGE_PRESETS)[number];

/** The address parameter that holds the preset. */
export const RANGE_PARAMETER = 'days';

const DAY_MS = 86_400_000;

/** "Last 7 days". */
export function presetLabel(days: DashboardRangePreset): string {
  return `Last ${String(days)} days`;
}

/** The preset the address asks for; anything else is the default. */
export function presetOf(value: string | null): DashboardRangePreset {
  return (
    DASHBOARD_RANGE_PRESETS.find((days) => String(days) === value) ?? DASHBOARD_DEFAULT_RANGE_DAYS
  );
}

/** The address with `days` set to the preset, or taken out for the default; other parameters stay. */
export function rangeHref(pathname: string, search: string, days: DashboardRangePreset): string {
  const parameters = new URLSearchParams(search);
  if (days === DASHBOARD_DEFAULT_RANGE_DAYS) {
    parameters.delete(RANGE_PARAMETER);
  } else {
    parameters.set(RANGE_PARAMETER, String(days));
  }
  const query = parameters.toString();
  return query === '' ? pathname : `${pathname}?${query}`;
}

/**
 * The dates the API is asked for: the last `days` days up to today, both counted, as UTC calendar dates
 * (the summaries and the provider reports count UTC days).
 */
export function rangeOfPreset(days: DashboardRangePreset, now: Date): { from: string; to: string } {
  const to = now.toISOString().slice(0, 10);
  const from = new Date(Date.parse(to) - (days - 1) * DAY_MS).toISOString().slice(0, 10);
  return { from, to };
}
