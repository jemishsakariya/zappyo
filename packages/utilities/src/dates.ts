/** Options for {@link formatDate}. */
export type FormatDateOptions = {
  /** A BCP 47 language tag. Default: `en`. */
  locale?: string;
  /** An IANA time zone such as `Europe/London`. Default: the runtime's own time zone. */
  timeZone?: string;
  dateStyle?: 'short' | 'medium' | 'long' | 'full';
  /** Leave out to show the date only. */
  timeStyle?: 'short' | 'medium' | 'long';
};

const DEFAULT_LOCALE = 'en';

/**
 * Format a date for people to read, without ever throwing.
 *
 * Accepts a `Date`, an ISO string (what the API sends) or a timestamp. Returns `null` when the value is
 * not a real date, an unknown time zone or an unknown locale, so a screen can show its own fallback instead
 * of "Invalid Date".
 */
export function formatDate(
  value: Date | string | number,
  options: FormatDateOptions = {},
): string | null {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;

  const { locale = DEFAULT_LOCALE, dateStyle = 'medium', ...rest } = options;
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle, ...rest }).format(date);
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}
