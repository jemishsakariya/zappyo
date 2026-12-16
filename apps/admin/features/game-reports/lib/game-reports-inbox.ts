import {
  GAME_REPORT_REASONS,
  ListGameReportsQuerySchema,
  type GameReportReason,
  type ListGameReportsQuery,
} from '@zappyo/validation';
import type { z } from 'zod';

import type { DataTableFilter } from '@/components/data-table';
import { InboxListStatusSchema, apiStatusOf } from '@/components/inbox';

/*
 * The game reports inbox's URL and words (P6-AD-07): the list route's query, with a status that opens on
 * the open reports (what the sidebar counts) and can show all of them; the reasons as the report form
 * names them (spec section 14).
 */

export const GameReportsInboxQuerySchema = ListGameReportsQuerySchema.extend({
  status: InboxListStatusSchema,
});
export type GameReportsInboxQuery = z.output<typeof GameReportsInboxQuerySchema>;

/** The list route's query for the inbox's URL state. */
export function gameReportsListQuery({
  status,
  ...rest
}: GameReportsInboxQuery): ListGameReportsQuery {
  const apiStatus = apiStatusOf(status);
  return apiStatus === undefined ? rest : { ...rest, status: apiStatus };
}

export const GAME_REPORT_REASON_LABELS: Record<GameReportReason, string> = {
  NOT_LOADING: 'Does not load',
  BROKEN_CONTROLS: 'Controls do not work',
  INAPPROPRIATE: 'Inappropriate content',
  COPYRIGHT: 'Copyright',
  MISLEADING: 'Misleading',
  ADVERTISING: 'Ads problem',
  OTHER: 'Other',
};

export const REASON_FILTER: DataTableFilter = {
  key: 'reason',
  label: 'Reason',
  options: GAME_REPORT_REASONS.map((reason) => ({
    value: reason,
    label: GAME_REPORT_REASON_LABELS[reason],
  })),
};

/** "1 open report" or "3 open reports" for the same game. */
export function similarText(count: number): string {
  return count === 1 ? '1 open report' : `${String(count)} open reports`;
}

/** The longest reason the disable route takes (`DisableGameBodySchema`). */
export const HIDE_REASON_LIMIT = 500;
