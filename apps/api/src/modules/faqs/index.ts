/**
 * The FAQ module (P4-BE-10): FAQ groups and questions for admins, the site and developer FAQs for the
 * public, and the game and category FAQs the game and category pages show.
 */
import type { DatabaseClient } from '@zappyo/database';

import type { AuditLog } from '../../common/audit/index.js';
import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import type { SanitizeHtml } from '../../common/html/sanitize.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { Clock } from '../../common/time/clock.js';
import { registerFaqsAdminRoutes } from './faqs.admin-routes.js';
import { createPublicFaqs, type PublicFaqs } from './faqs.public-service.js';
import { createFaqsRepository } from './faqs.repository.js';
import { registerPublicFaqsRoutes } from './faqs.routes.js';
import { createFaqsService } from './faqs.service.js';

export { deleteCategoryFaqGroups, moveCategoryFaqGroups } from './faqs.owner-changes.js';
export type { PublicFaqs } from './faqs.public-service.js';

export interface FaqsModuleDependencies {
  database: DatabaseClient;
  audit: AuditLog;
  clock: Clock;
  sanitizeHtml: SanitizeHtml;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate'>;
}

export interface FaqsModule {
  /** The FAQs the game and category pages show. */
  publicFaqs: PublicFaqs;
}

export function faqsModule(
  app: ZappyoApp,
  { database, audit, clock, sanitizeHtml, cacheInvalidator }: FaqsModuleDependencies,
): FaqsModule {
  const repository = createFaqsRepository();
  const publicFaqs = createPublicFaqs({ database, repository });
  registerFaqsAdminRoutes(app, {
    service: createFaqsService({
      database,
      repository,
      audit,
      clock,
      sanitizeHtml,
      cacheInvalidator,
    }),
  });
  registerPublicFaqsRoutes(app, { publicFaqs });
  return { publicFaqs };
}
