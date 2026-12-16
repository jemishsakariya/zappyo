import { formatDate } from '@zappyo/utilities';
import { ListDevelopersQuerySchema } from '@zappyo/validation';
import { z } from 'zod';

import type { DataTableFilter } from '@/components/data-table';

/*
 * The developers screens (P6-AD-11): the list's URL state and filter, and the internal notes form. A
 * developer is made by their first submission; staff read them and keep notes, never create or delete.
 */

/** The list's URL: the list route's own query. */
export const DevelopersQuerySchema = ListDevelopersQuerySchema;

export const VERIFIED_FILTER: DataTableFilter = {
  key: 'verified',
  label: 'Email',
  options: [
    { value: 'true', label: 'Email verified' },
    { value: 'false', label: 'Email not verified' },
  ],
};

/** The longest internal notes the API takes (`UpdateDeveloperBodySchema`). */
export const DEVELOPER_NOTES_LIMIT = 10_000;

export const DeveloperNotesFormSchema = z.object({
  internalNotes: z.string().max(DEVELOPER_NOTES_LIMIT, 'Use at most 10,000 characters.'),
});
export type DeveloperNotesValues = z.input<typeof DeveloperNotesFormSchema>;

/** "16 Dec 2026", or the fallback for a date that is not there. */
export function dayText(iso: string | null, fallback = 'Never'): string {
  if (iso === null) {
    return fallback;
  }
  return formatDate(iso, { locale: 'en-GB' }) ?? fallback;
}

/** "3 submissions", "1 game". */
export function countText(count: number, one: string, many: string): string {
  return `${String(count)} ${count === 1 ? one : many}`;
}
