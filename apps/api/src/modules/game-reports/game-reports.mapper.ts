/** Turns game report rows into the admin contracts. */
import type { AdminGameReport, AdminGameReportListItem } from '@zappyo/validation';

import { toInboxEvent } from '../../common/inbox/index.js';
import type { GameReportListRow, GameReportRow } from './game-reports.repository.js';

export function toAdminGameReportListItem(
  row: GameReportListRow,
  similarOpenCount: number,
): AdminGameReportListItem {
  return {
    id: row.id,
    game: row.game,
    reason: row.reason,
    status: row.status,
    priority: row.priority,
    similarOpenCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toAdminGameReport(row: GameReportRow, similarOpenCount: number): AdminGameReport {
  return {
    ...toAdminGameReportListItem(row, similarOpenCount),
    message: row.message,
    reporterEmail: row.reporterEmail,
    buildId: row.buildId,
    pageUrl: row.pageUrl,
    viewport: row.viewport,
    userAgent: row.userAgent,
    resolution: row.resolution,
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
    resolvedBy: row.resolvedByAdmin,
    events: row.events.map(toInboxEvent),
  };
}
