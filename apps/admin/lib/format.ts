/*
 * Admin-only formatting. Sizes count in 1024s, like the upload limits in settings (`50 MB` is 50 × 1024²
 * bytes), so a limit and the size of a refused file read the same way.
 */

const UNITS = ['KB', 'MB', 'GB', 'TB'] as const;
const STEP = 1024;

function roundOff(value: number): number {
  return Math.round(value * 10) / 10;
}

/** A size for people: `512 bytes`, `1.5 MB`, `50 MB`. One decimal at most, none when it is zero. */
export function formatFileSize(bytes: number): string {
  if (bytes < STEP) {
    return bytes === 1 ? '1 byte' : `${String(bytes)} bytes`;
  }
  let value = bytes / STEP;
  let unit = 0;
  // Compare the rounded value, so 1023.99 KB reads `1 MB`, not `1,024 KB`.
  while (roundOff(value) >= STEP && unit < UNITS.length - 1) {
    value /= STEP;
    unit += 1;
  }
  return `${roundOff(value).toLocaleString('en', { maximumFractionDigits: 1 })} ${UNITS[unit] ?? ''}`;
}

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** "1 day", "3 days". */
function countOf(amount: number, unit: string): string {
  return amount === 1 ? `1 ${unit}` : `${amount.toLocaleString('en')} ${unit}s`;
}

/**
 * How long something has waited for staff, in its largest whole unit, rounded down: `under a minute`,
 * `12 minutes`, `5 hours`, `3 days`. It reads after "Waiting" (the submissions queue's column, P6-AD-02).
 * A time in the future (the admin's clock is behind) counts as just now; a value that is not a date gives
 * `null`, so the screen shows its own fallback.
 */
export function formatWaitingTime(since: string | Date, now: number = Date.now()): string | null {
  const start = since instanceof Date ? since.getTime() : Date.parse(since);
  if (Number.isNaN(start)) {
    return null;
  }
  const waited = Math.max(0, now - start);
  if (waited >= DAY_MS) {
    return countOf(Math.floor(waited / DAY_MS), 'day');
  }
  if (waited >= HOUR_MS) {
    return countOf(Math.floor(waited / HOUR_MS), 'hour');
  }
  if (waited >= MINUTE_MS) {
    return countOf(Math.floor(waited / MINUTE_MS), 'minute');
  }
  return 'under a minute';
}
