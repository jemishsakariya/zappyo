/**
 * The games module: admin game management, publication, bulk actions, manual order, the external URL method
 * and the public game resource (kyp/backend/api-design.md, games).
 */
import type { DatabaseClient } from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';
import type { RuntimeConfig } from '@zappyo/validation';
import type { Logger } from 'pino';

import type { AuditLog } from '../../common/audit/index.js';
import type { Cache } from '../../common/cache/cache.js';
import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import type { EmailNotifier } from '../../common/email/index.js';
import type { SanitizeHtml } from '../../common/html/sanitize.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { JobProducer } from '../../common/queues/job-producer.js';
import type { Clock } from '../../common/time/clock.js';
import type { PublicFaqs } from '../faqs/index.js';
import type { SeoResolver } from '../seo/index.js';
import type { ExternalCheckOptions } from './external-source.check.js';
import { createExternalSourceService } from './external-source.service.js';
import { createGamesBulkService } from './games-bulk.service.js';
import { registerGamesRoutes } from './games.admin-routes.js';
import { registerGamesInternalRoutes } from './games.internal-routes.js';
import { createPublicGamesRepository } from './games.public-repository.js';
import { registerPublicGamesRoutes } from './games.routes.js';
import { createPublicGamesService, type PublicGamesService } from './games.public-service.js';
import { createGamesRepository } from './games.repository.js';
import { createGamesService } from './games.service.js';
import { createDraftGames, type DraftGames } from './games.drafts.js';

export type { DraftGames, SubmissionDraft } from './games.drafts.js';
export { DEFAULT_GAME_KEY_PREFIX, generateGameKey } from './games.rules.js';

export interface GamesModuleDependencies {
  database: DatabaseClient;
  publicUrls: Pick<PublicUrls, 'media'>;
  sanitizeHtml: SanitizeHtml;
  audit: AuditLog;
  clock: Clock;
  cache: Cache;
  cacheInvalidator: CacheInvalidator;
  jobs: JobProducer;
  logger: Logger;
  /** `API_INTERNAL_SECRET`, sent by the worker to start the scheduled publish and the URL rechecks. */
  internalSecret: string;
  /** The trusted external domains setting (settings group `games`). */
  readTrustedDomains: () => Promise<readonly string[]>;
  /** The fewest votes a shown rating needs (settings group `player`). */
  readRatingMinimum: () => Promise<number>;
  /** The runtime configuration of a game without its own (settings group `games`, `playerDefaults`). */
  readRuntimeDefaults: () => Promise<RuntimeConfig>;
  /** The website's origin, which an external game page must let frame it. */
  webOrigin: string;
  /** Gives the public game page its `seo` block. */
  seo: Pick<SeoResolver, 'forItem'>;
  /** Gives the public game page its FAQ groups. */
  faqs: Pick<PublicFaqs, 'forGame'>;
  /** Staff emails (a published external game that keeps failing its check). */
  notifier: Pick<EmailNotifier, 'notifyStaff'>;
  /** The admin panel's origin, for links in staff emails. */
  adminOrigin: string;
  /** Tests only: how the external URL check connects. */
  externalFetch?: ExternalCheckOptions['fetch'];
  /** The first letter of new game keys (`GAME_KEY_PREFIX`, decision 0039). */
  gameKeyPrefix?: string;
}

/**
 * What other modules may use: the public game reads (search turns its ranked ids into tiles with it) and
 * the draft games a converted submission becomes.
 */
export interface GamesModule {
  publicGames: PublicGamesService;
  draftGames: DraftGames;
}

export function gamesModule(app: ZappyoApp, dependencies: GamesModuleDependencies): GamesModule {
  const {
    internalSecret,
    readTrustedDomains,
    readRatingMinimum,
    webOrigin,
    externalFetch,
    faqs,
    ...serviceDependencies
  } = dependencies;
  const repository = createGamesRepository();
  const service = createGamesService({ ...serviceDependencies, repository });
  const externalSource = createExternalSourceService({
    database: dependencies.database,
    repository,
    audit: dependencies.audit,
    clock: dependencies.clock,
    jobs: dependencies.jobs,
    cacheInvalidator: dependencies.cacheInvalidator,
    readTrustedDomains,
    webOrigin,
    notifier: dependencies.notifier,
    adminOrigin: dependencies.adminOrigin,
    ...(externalFetch === undefined ? {} : { fetchOptions: externalFetch }),
  });
  const bulk = createGamesBulkService({
    games: service,
    cacheInvalidator: dependencies.cacheInvalidator,
    categoryExists: async (categoryId) =>
      (await repository.existingCategoryIds(dependencies.database, [categoryId])).length === 1,
    logger: dependencies.logger,
  });
  registerGamesRoutes(app, { service, externalSource, bulk });
  registerGamesInternalRoutes(app, { service, externalSource, internalSecret });
  const publicGames = createPublicGamesService({
    database: dependencies.database,
    publicUrls: dependencies.publicUrls,
    clock: dependencies.clock,
    repository: createPublicGamesRepository(),
    cache: dependencies.cache,
    readRatingMinimum,
    readRuntimeDefaults: dependencies.readRuntimeDefaults,
    seo: dependencies.seo,
    faqs,
  });
  registerPublicGamesRoutes(app, { service: publicGames });
  const draftGames = createDraftGames({
    repository,
    audit: dependencies.audit,
    isKeyTaken: async (transaction, key) => repository.isGameKeyTaken(transaction, key),
    readRuntimeDefaults: dependencies.readRuntimeDefaults,
    ...(dependencies.gameKeyPrefix === undefined
      ? {}
      : { gameKeyPrefix: dependencies.gameKeyPrefix }),
  });
  return { publicGames, draftGames };
}
