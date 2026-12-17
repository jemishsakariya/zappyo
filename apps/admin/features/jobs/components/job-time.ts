import { formatDate } from '@zappyo/utilities';

/** "16 Dec 2026, 14:05:09", in the admin's own time zone. */
export function jobTimeText(iso: string): string {
  return formatDate(iso, { locale: 'en-GB', timeStyle: 'medium' }) ?? iso;
}
