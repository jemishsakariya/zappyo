/**
 * The game reports inbox, `/v1/admin/game-reports…` (kyp/backend/api-design.md, game-reports). Every route
 * needs `reports.manage`. There is no delete: a report is resolved or dismissed.
 */
import {
  AdminGameReportListItemSchema,
  AdminGameReportSchema,
  dataOf,
  GameReportParamsSchema,
  listOf,
  ListGameReportsQuerySchema,
  UpdateInboxItemBodySchema,
} from '@zappyo/validation';

import { requireAdminSession } from '../../common/auth/permission-guard.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { GameReportsService } from './game-reports.service.js';

const TAGS = ['game-reports'];
const PERMISSION = 'reports.manage';

export function registerGameReportsAdminRoutes(
  app: ZappyoApp,
  { service }: { service: GameReportsService },
): void {
  app.get('/v1/admin/game-reports', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'List game reports, each with the number of open reports of its game',
      tags: TAGS,
      querystring: ListGameReportsQuerySchema,
      response: { 200: listOf(AdminGameReportListItemSchema) },
    },
    handler: async (request) => service.list(request.query),
  });

  app.get('/v1/admin/game-reports/:reportId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'One game report with its notes and history',
      tags: TAGS,
      params: GameReportParamsSchema,
      response: { 200: dataOf(AdminGameReportSchema) },
    },
    handler: async (request) => ({ data: await service.get(request.params.reportId) }),
  });

  app.patch('/v1/admin/game-reports/:reportId', {
    config: { permission: PERMISSION },
    schema: {
      summary: 'Change the status, priority or resolution of a report, or add a note',
      tags: TAGS,
      params: GameReportParamsSchema,
      body: UpdateInboxItemBodySchema,
      response: { 200: dataOf(AdminGameReportSchema) },
    },
    handler: async (request) => ({
      data: await service.update(
        requireAdminSession(request),
        request.params.reportId,
        request.body,
      ),
    }),
  });
}
