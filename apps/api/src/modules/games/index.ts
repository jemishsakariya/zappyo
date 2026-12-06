/** The games module: admin game management (kyp/backend/api-design.md, games). */
import type { DatabaseClient } from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';

import type { AuditLog } from '../../common/audit/index.js';
import type { SanitizeHtml } from '../../common/html/sanitize.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { Clock } from '../../common/time/clock.js';
import { registerGamesRoutes } from './games.admin-routes.js';
import { createGamesRepository } from './games.repository.js';
import { createGamesService } from './games.service.js';

export interface GamesModuleDependencies {
  database: DatabaseClient;
  publicUrls: Pick<PublicUrls, 'media'>;
  sanitizeHtml: SanitizeHtml;
  audit: AuditLog;
  clock: Clock;
}

export function gamesModule(app: ZappyoApp, dependencies: GamesModuleDependencies): void {
  registerGamesRoutes(app, {
    service: createGamesService({ ...dependencies, repository: createGamesRepository() }),
  });
}
