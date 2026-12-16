import {
  GAME_TYPES,
  ListSubmissionsQuerySchema,
  SUBMISSION_STATUSES,
  type ListSubmissionsQuery,
} from '@zappyo/validation';
import { z } from 'zod';

import type { DataTableFilter } from '@/components/data-table';
import { STATUS_LOOKS } from '@/components/status-badge/status-map';
import { GAME_TYPE_LABELS } from '@/lib/game-type-labels';

/*
 * The submissions queue's URL (P6-AD-02): the list route's query, with a status that opens on "Needs
 * review" (`PENDING_REVIEW`, what the sidebar counts, P6-AD-08) and can show every status.
 */

/** "All statuses": the one filter value the API does not have, as no `status` means every status. */
export const ALL_SUBMISSION_STATUSES = 'ALL';

/** The status the queue opens on: the one the sidebar badge counts. */
export const DEFAULT_QUEUE_STATUS = 'PENDING_REVIEW';

export const SubmissionsQueueSchema = ListSubmissionsQuerySchema.extend({
  status: z.enum([...SUBMISSION_STATUSES, ALL_SUBMISSION_STATUSES]).default(DEFAULT_QUEUE_STATUS),
});
export type SubmissionsQueueQuery = z.output<typeof SubmissionsQueueSchema>;

/** The list route's query for the queue's URL state: no `status` for "All statuses". */
export function submissionsListQuery({
  status,
  ...rest
}: SubmissionsQueueQuery): ListSubmissionsQuery {
  return status === ALL_SUBMISSION_STATUSES ? rest : { ...rest, status };
}

/**
 * The status filter: "Needs review" while the URL sets none (the default is never written in the URL),
 * every other status, or all of them.
 */
export const SUBMISSION_STATUS_FILTER: DataTableFilter = {
  key: 'status',
  label: 'Status',
  unsetLabel: `Status: ${STATUS_LOOKS.submission[DEFAULT_QUEUE_STATUS].label.toLowerCase()}`,
  options: [
    ...SUBMISSION_STATUSES.filter((status) => status !== DEFAULT_QUEUE_STATUS).map((status) => ({
      value: status,
      label: STATUS_LOOKS.submission[status].label,
    })),
    { value: ALL_SUBMISSION_STATUSES, label: 'All statuses' },
  ],
};

export const SUBMISSION_GAME_TYPE_FILTER: DataTableFilter = {
  key: 'gameType',
  label: 'Game type',
  options: GAME_TYPES.map((type) => ({ value: type, label: GAME_TYPE_LABELS[type] })),
};
