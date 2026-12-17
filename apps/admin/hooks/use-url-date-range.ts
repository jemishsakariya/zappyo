'use client';

import type { DateRange } from '@zappyo/validation';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useMemo, useState } from 'react';

import { DEFAULT_RANGE_DAYS, rangeFromSearch, searchWithRange } from '@/lib/date-range';

/** A report's date range, read from and written to the URL (P7-AD-01). */
export type UrlDateRange = {
  /** The range to ask the API for: always valid. */
  readonly range: DateRange;
  /** "Today" for the presets: fixed when the screen opens, so a report does not shift at midnight. */
  readonly now: Date;
  /** Writes a new range into the URL (replacing the history entry, as filters do). */
  readonly setRange: (range: DateRange) => void;
};

/**
 * The one way a report screen reads and writes its date range: `?from&to` in the URL, so a link or a
 * reload opens the same report. Without a range in the URL the report covers the last `defaultDays` days.
 */
export function useUrlDateRange(defaultDays: number = DEFAULT_RANGE_DAYS): UrlDateRange {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  const [now] = useState(() => new Date());

  const range = useMemo(
    () => rangeFromSearch(new URLSearchParams(search), now, defaultDays),
    [search, now, defaultDays],
  );
  const setRange = useCallback(
    (next: DateRange) => {
      router.replace(`${pathname}?${searchWithRange(search, next)}`, { scroll: false });
    },
    [router, pathname, search],
  );
  return useMemo(() => ({ range, now, setRange }), [range, now, setRange]);
}
