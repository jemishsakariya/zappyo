/**
 * `POST /v1/games/{slug}/reports` (kyp/backend/api-design.md, game-reports): a visitor reports a problem
 * with a public game. It has its own rate limit, the bot check and an `Idempotency-Key` (decision 0028
 * section 4).
 */
import {
  CreateGameReportBodySchema,
  dataOf,
  GameReportSentSchema,
  GameReportSlugParamsSchema,
} from '@zappyo/validation';

import type { ZappyoApp } from '../../common/http/app-types.js';
import { requestContextOf } from '../../common/http/request-context.js';
import type { GameReportsService } from './game-reports.service.js';

export function registerPublicGameReportsRoutes(
  app: ZappyoApp,
  { service }: { service: GameReportsService },
): void {
  app.post('/v1/games/:slug/reports', {
    config: { rateLimit: 'game-report', botCheck: true, idempotency: true, feature: 'gameReports' },
    schema: {
      summary:
        'Report a problem with a game (needs an Idempotency-Key header and a bot-check token)',
      tags: ['game-reports'],
      params: GameReportSlugParamsSchema,
      body: CreateGameReportBodySchema,
      response: { 201: dataOf(GameReportSentSchema) },
    },
    handler: async (request, reply) => {
      await service.create(request.params.slug, request.body, requestContextOf(request));
      return reply
        .code(201)
        .header('cache-control', 'no-store')
        .send({ data: { sent: true } });
    },
  });
}
