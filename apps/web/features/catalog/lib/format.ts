/*
 * How the website writes numbers and dates (kyp/frontend/ui-ux-design-system.md: real numbers only). Every
 * function takes the locale so a later language switch changes nothing here; the site is English today.
 */

export const SITE_LOCALE = 'en';

/** A count as a tile shows it: `999`, `1K`, `133K`, `4.9M`. */
export function formatCompactCount(count: number, locale: string = SITE_LOCALE): string {
  return new Intl.NumberFormat(locale, {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(count);
}

/** A full count with grouping: `1,234,567`. */
export function formatCount(count: number, locale: string = SITE_LOCALE): string {
  return new Intl.NumberFormat(locale).format(count);
}

/** A date as `Dec 1, 2026`, the same for every visitor (the API's dates are UTC). */
export function formatDate(iso: string, locale: string = SITE_LOCALE): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(iso),
  );
}

const RELATIVE_UNITS: ReadonlyArray<readonly [Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 365 * 24 * 60 * 60],
  ['month', 30 * 24 * 60 * 60],
  ['week', 7 * 24 * 60 * 60],
  ['day', 24 * 60 * 60],
  ['hour', 60 * 60],
  ['minute', 60],
];

/**
 * How long ago a date was: `3 days ago`, `last week`, `just now`. `now` is passed in so a server render and
 * a test give the same answer. A date in the future reads as `just now`.
 */
export function formatRelativeDate(iso: string, now: Date, locale: string = SITE_LOCALE): string {
  const secondsAgo = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 1000));
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  for (const [unit, seconds] of RELATIVE_UNITS) {
    if (secondsAgo >= seconds) {
      return format.format(-Math.floor(secondsAgo / seconds), unit);
    }
  }
  return 'just now';
}
