import { dataOf, GameReportSentSchema, type CreateGameReportBody } from '@zappyo/validation';

import { apiRequest } from './api-client';

const GameReportSentResponseSchema = dataOf(GameReportSentSchema);

/**
 * Reports a problem with a public game (`POST /v1/games/{slug}/reports`, backend P6-BE-14), from the
 * browser. `idempotencyKey` stays the same while the same report is retried, so it is stored once.
 */
export async function sendGameReport(
  slug: string,
  body: CreateGameReportBody,
  idempotencyKey: string,
): Promise<void> {
  await apiRequest(`/v1/games/${encodeURIComponent(slug)}/reports`, {
    schema: GameReportSentResponseSchema,
    method: 'POST',
    body,
    idempotencyKey,
  });
}
