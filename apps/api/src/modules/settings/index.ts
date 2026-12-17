/**
 * The settings module: the settings engine, its public and admin routes, the admin branding settings
 * with media ids (decision 0026's pattern), and maintenance mode (kyp/backend/api-design.md, settings).
 */
import type { DatabaseClient } from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';
import type { Logger } from 'pino';

import type { AuditLog } from '../../common/audit/index.js';
import type { Cache } from '../../common/cache/cache.js';
import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import type { SecretBox } from '../../common/crypto/index.js';
import type { EmailOutbox } from '../../common/email/index.js';
import type { ZappyoApp } from '../../common/http/app-types.js';
import type { Clock } from '../../common/time/clock.js';
import { createFeatureFlags, registerFeatureFlags, type FeatureFlags } from './features.js';
import { createBrandingRepository } from './settings.branding-repository.js';
import { registerBrandingSettingsRoutes } from './settings.branding-routes.js';
import { createBrandingSettingsService } from './settings.branding.js';
import { registerMaintenanceMode } from './settings.maintenance-mode.js';
import { registerSettingsAdminRoutes } from './settings.admin-routes.js';
import { settingsGroupDefinitions } from './settings.groups.js';
import { createSettingsRepository } from './settings.repository.js';
import { registerPublicSettingsRoutes } from './settings.routes.js';
import { createSettingsService, type SettingsService } from './settings.service.js';
import { createTestEmailSender } from './settings.test-email.js';

export { featureFlagOf, type FeatureFlags } from './features.js';
export { settingsGroupDefinitions, type SettingsGroupDefinitions } from './settings.groups.js';
export { createSettingsRepository } from './settings.repository.js';
export {
  createSettingsService,
  type SettingsAuditEntry,
  type SettingsService,
} from './settings.service.js';

export interface SettingsModuleDependencies {
  database: DatabaseClient;
  secretBox: SecretBox;
  audit: AuditLog;
  cache: Cache;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate'>;
  publicUrls: Pick<PublicUrls, 'media'>;
  logger: Logger;
  clock: Clock;
  emailOutbox: EmailOutbox;
  adminOrigin: string;
}

/** The settings engine, and the feature flags read from it. */
export interface SettingsModule extends SettingsService {
  flags: FeatureFlags;
}

export function settingsModule(
  app: ZappyoApp,
  dependencies: SettingsModuleDependencies,
): SettingsModule {
  const { emailOutbox, adminOrigin, ...serviceDependencies } = dependencies;
  const service = createSettingsService({
    ...serviceDependencies,
    repository: createSettingsRepository(),
    groups: settingsGroupDefinitions(),
  });
  registerMaintenanceMode(app, { readSettings: () => service.publicSettings() });
  const flags = createFeatureFlags({ readSettings: () => service.publicSettings() });
  registerFeatureFlags(app, { flags });
  registerPublicSettingsRoutes(app, { service });
  registerSettingsAdminRoutes(app, {
    service,
    testEmail: createTestEmailSender({ settings: service, outbox: emailOutbox, adminOrigin }),
  });
  registerBrandingSettingsRoutes(app, {
    service: createBrandingSettingsService({
      database: serviceDependencies.database,
      repository: createBrandingRepository(),
      settings: service,
      publicUrls: serviceDependencies.publicUrls,
    }),
  });
  return { ...service, flags };
}
