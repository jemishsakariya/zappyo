/**
 * The advertising module (Phase 5; decision 0027): providers, placements, ad units, campaigns, the ad and
 * consent settings, `ads.txt`, the public ad configuration, the ad report and a game's ads switch
 * (kyp/backend/api-design.md, advertisements).
 */
import type { DatabaseClient } from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';

import type { AuditLog } from '../../common/audit/index.js';
import type { Cache } from '../../common/cache/cache.js';
import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import type { SecretBox } from '../../common/crypto/index.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { Clock } from '../../common/time/clock.js';
import type { SettingsService } from '../settings/index.js';
import { registerAdsAdminRoutes } from './ads.admin-routes.js';
import { createAdsChanges } from './ads.changes.js';
import { createAdsRepository } from './ads.repository.js';
import { registerPublicAdsRoutes } from './ads.routes.js';
import { createAdsSettingsService } from './ads-settings.service.js';
import { createAdCampaignsService } from './campaigns.service.js';
import { createGameAdsService } from './game-ads.service.js';
import { registerAdsInventoryRoutes } from './inventory.admin-routes.js';
import { createAdPlacementsService } from './placements.service.js';
import { createAdProvidersService } from './providers.service.js';
import { createPublicAdsService } from './public-ads.service.js';
import { createAdReportsService, type AdReportsService } from './reports.service.js';
import { createAdUnitsService } from './units.service.js';

export { buildPublicAdsConfig } from './public-config.builder.js';

export interface AdvertisementsModuleDependencies {
  database: DatabaseClient;
  settings: Pick<SettingsService, 'getGroup' | 'saveGroup'>;
  secretBox: SecretBox;
  audit: AuditLog;
  cache: Pick<Cache, 'getOrLoad' | 'invalidate'>;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate'>;
  publicUrls: Pick<PublicUrls, 'media'>;
  clock: Clock;
}

/** What other modules use: the ad report (the dashboard's ad part). */
export interface AdvertisementsModule {
  reports: AdReportsService;
}

export function advertisementsModule(
  app: ZappyoApp,
  {
    database,
    settings,
    secretBox,
    audit,
    cache,
    cacheInvalidator,
    publicUrls,
    clock,
  }: AdvertisementsModuleDependencies,
): AdvertisementsModule {
  const repository = createAdsRepository();
  const changes = createAdsChanges({ database, audit, cacheInvalidator });
  const adsSettings = createAdsSettingsService({ database, repository, settings, clock });
  const reports = createAdReportsService({ database, repository });
  registerAdsAdminRoutes(app, {
    settings: adsSettings,
    providers: createAdProvidersService({
      database,
      repository,
      changes,
      secretBox,
      clock,
      readAdsTxt: async () => (await adsSettings.readAds()).adsTxt,
    }),
    reports,
    gameAds: createGameAdsService({ database, audit, cacheInvalidator, clock }),
  });
  registerAdsInventoryRoutes(app, {
    placements: createAdPlacementsService({ database, repository, changes, clock }),
    units: createAdUnitsService({ database, repository, changes, clock }),
    campaigns: createAdCampaignsService({ database, repository, changes, clock, publicUrls }),
  });
  registerPublicAdsRoutes(app, {
    service: createPublicAdsService({ database, repository, settings, cache, clock, publicUrls }),
  });
  return { reports };
}
