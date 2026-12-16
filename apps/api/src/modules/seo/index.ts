/**
 * The SEO module (kyp/backend/api-design.md, SEO; decision 0025): the `seo` settings, per-page overrides,
 * the `seo` block of public responses, redirects, and the sitemap and robots data. The modules whose public
 * paths move call `recordMovedPath`, `releasePath` and `changePublicPath` in their own transaction.
 *
 * `createSeo` builds the resolver first, because the public games, categories, tags and collections services
 * need it; `seoModule` then registers the routes.
 */
import type { DatabaseClient } from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';
import { SeoSettingsSchema, type SeoSettings } from '@zappyo/validation';

import type { AuditLog } from '../../common/audit/index.js';
import type { Cache } from '../../common/cache/cache.js';
import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { JobProducer } from '../../common/queues/job-producer.js';
import type { Clock } from '../../common/time/clock.js';
import type { SettingsService } from '../settings/index.js';
import { registerPublicRedirectRoutes, registerRedirectAdminRoutes } from './redirects.routes.js';
import { createRedirectsService } from './redirects.service.js';
import { registerSeoReportRoutes } from './reports.routes.js';
import { createSeoReportsService } from './reports.service.js';
import { registerSeoAdminRoutes } from './seo.admin-routes.js';
import { createSeoRepository, type SeoRepository } from './seo.repository.js';
import { createSeoResolver, type SeoResolver } from './seo.resolver.js';
import { registerPublicSeoRoutes } from './seo.routes.js';
import { createSeoService } from './seo.service.js';
import { registerSitemapRoutes } from './sitemap.routes.js';
import { createSitemapService } from './sitemap.service.js';

export { changePublicPath, recordMovedPath, releasePath } from './redirects.store.js';
export type { SeoResolver } from './seo.resolver.js';
export { isCategoryIndexable, isTagIndexable } from './seo.rules.js';
export {
  blogPostSubject,
  categorySubject,
  collectionSubject,
  gameSubject,
  pageSubject,
  tagSubject,
} from './seo.subjects.js';

export interface Seo {
  repository: SeoRepository;
  resolver: SeoResolver;
}

export interface SeoDependencies {
  database: DatabaseClient;
  cache: Pick<Cache, 'getOrLoad'>;
  publicUrls: Pick<PublicUrls, 'media'>;
  settings: Pick<SettingsService, 'getGroup' | 'saveGroup' | 'publicSettings'>;
}

export function createSeo({ database, cache, publicUrls, settings }: SeoDependencies): Seo {
  const repository = createSeoRepository();
  const resolver = createSeoResolver({
    database,
    repository,
    cache,
    publicUrls,
    loadSeoSettings: async (): Promise<SeoSettings> =>
      SeoSettingsSchema.parse((await settings.getGroup('seo')).values),
    readSiteIdentity: async () => {
      const { siteName, tagline } = await settings.publicSettings();
      return { siteName, tagline };
    },
  });
  return { repository, resolver };
}

export interface SeoModuleDependencies extends SeoDependencies {
  seo: Seo;
  audit: AuditLog;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate'>;
  jobs: Pick<JobProducer, 'enqueue'>;
  clock: Clock;
  /** The website's origin: full links to it in content are checked by the broken-links report. */
  webOrigin: string;
  internalSecret: string;
}

export function seoModule(
  app: ZappyoApp,
  {
    seo,
    database,
    cache,
    settings,
    audit,
    cacheInvalidator,
    publicUrls,
    jobs,
    clock,
    webOrigin,
    internalSecret,
  }: SeoModuleDependencies,
): void {
  registerSeoAdminRoutes(app, {
    service: createSeoService({
      database,
      repository: seo.repository,
      resolver: seo.resolver,
      settings,
      audit,
      cacheInvalidator,
      publicUrls,
    }),
  });
  registerPublicSeoRoutes(app, { resolver: seo.resolver });
  const redirects = createRedirectsService({ database, cache, audit, cacheInvalidator });
  registerRedirectAdminRoutes(app, { service: redirects });
  registerPublicRedirectRoutes(app, { service: redirects });
  registerSitemapRoutes(app, {
    service: createSitemapService({
      database,
      publicUrls,
      seoSettings: async () => seo.resolver.settings(),
    }),
  });
  registerSeoReportRoutes(app, {
    service: createSeoReportsService({
      database,
      resolver: seo.resolver,
      jobs,
      clock,
      webOrigin,
    }),
    internalSecret,
  });
}
