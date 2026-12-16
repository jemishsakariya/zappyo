import {
  AdminGameReportListItemSchema,
  AdminGameReportSchema,
  type AdminGameReport,
  type AdminGameReportListItem,
  type ListGameReportsQuery,
  type UpdateInboxItemBody,
} from '@zappyo/validation';
import { z } from 'zod';

import { apiClient, type ListResult } from '@/services/api-client';

/*
 * Plain calls to the admin game report routes (kyp/backend/api-design.md, game-reports; P6-BE-14), and the
 * games' emergency switch for Hide game. No React here: the hooks are in game-reports.queries.ts.
 */

function reportPath(reportId: string): string {
  return `/game-reports/${encodeURIComponent(reportId)}`;
}

/** `GET /game-reports` (`reports.manage`): a page of reports with their game and similar open count. */
export function listGameReports(
  params: ListGameReportsQuery,
  signal?: AbortSignal,
): Promise<ListResult<AdminGameReportListItem>> {
  return apiClient.list('/game-reports', AdminGameReportListItemSchema, {
    query: params,
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `GET /game-reports/:id`: the report with what the visitor sent and its events, oldest first. */
export function getGameReport(reportId: string, signal?: AbortSignal): Promise<AdminGameReport> {
  return apiClient.get(reportPath(reportId), AdminGameReportSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `PATCH /game-reports/:id`: as the contact `PATCH`. Answers the whole report. */
export function updateGameReport(
  reportId: string,
  body: UpdateInboxItemBody,
): Promise<AdminGameReport> {
  return apiClient.send('PATCH', reportPath(reportId), AdminGameReportSchema, { body });
}

/** What Hide game needs of the answer: that the game is now disabled. */
const DisabledGameSchema = z.object({ id: z.string(), isDisabled: z.boolean() });

/**
 * `POST /games/:id/disable` (`games.publish`): the emergency switch, with the reason for the audit log
 * (decision 0028 section 9). The game stops loading for players at once.
 */
export async function disableGame(gameId: string, reason: string): Promise<void> {
  await apiClient.send('POST', `/games/${encodeURIComponent(gameId)}/disable`, DisabledGameSchema, {
    body: { reason },
  });
}
