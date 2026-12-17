/**
 * The game reports module: the public report route and the admin game reports inbox
 * (kyp/backend/api-design.md, game-reports; P6-BE-14).
 */
import type { DatabaseClient } from '@zappyo/database';

import type { IpHasher } from '../../common/crypto/index.js';
import type { EmailNotifier } from '../../common/email/index.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { Clock } from '../../common/time/clock.js';
import type { ApiEventRecorder } from '../analytics/index.js';
import { registerGameReportsAdminRoutes } from './game-reports.admin-routes.js';
import { createGameReportsRepository } from './game-reports.repository.js';
import { registerPublicGameReportsRoutes } from './game-reports.routes.js';
import { createGameReportsService } from './game-reports.service.js';

export interface GameReportsModuleDependencies {
  database: DatabaseClient;
  notifier: Pick<EmailNotifier, 'notifyStaff'>;
  hashIp: IpHasher;
  clock: Clock;
  adminOrigin: string;
  /** Records `game_report_submitted` for analytics (P7-BE-02). */
  recordEvent: ApiEventRecorder;
}

/** What other modules may use: the open count, for the inbox counts. */
export interface GameReportsModule {
  countOpen: () => Promise<number>;
}

export function gameReportsModule(
  app: ZappyoApp,
  dependencies: GameReportsModuleDependencies,
): GameReportsModule {
  const repository = createGameReportsRepository(dependencies.database);
  const service = createGameReportsService({ ...dependencies, repository });
  registerPublicGameReportsRoutes(app, { service });
  registerGameReportsAdminRoutes(app, { service });
  return { countOpen: () => repository.countOpen(dependencies.database) };
}
