/**
 * The settings engine (kyp/backend/api-design.md, settings).
 *
 * Rules:
 * - Each group is one `site_settings` row, checked with its group's schema before it is saved. A group that
 *   has never been saved reads as its defaults with `updatedAt: null`.
 * - Secret fields are stored together, encrypted, in `secret_value_encrypted`. They are never returned: the
 *   admin panel only sees `{ isSet }`. On save a string sets a secret, `null` clears it and a missing name
 *   keeps it.
 * - A save sends the `updatedAt` it loaded; when someone saved in between, it is refused (`STALE_UPDATE`).
 * - Every save is audit-logged with the values before and after; secrets only as names that changed.
 * - The public settings are built field by field from an allowlist and cached for 10 minutes in the
 *   `settings:public` read group, which every change tagged `settings` clears: any saved group, an ad
 *   provider switched, the developer terms page published or withdrawn (kyp/backend/caching.md).
 */
import { isUniqueConstraintError, runInTransaction, type DatabaseClient } from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';
import {
  AnalyticsSettingsSchema,
  BrandingSettingsSchema,
  FeaturesSettingsSchema,
  GeneralSettingsSchema,
  GamesSettingsSchema,
  MaintenanceSettingsSchema,
  PublicSettingsSchema,
  RegistrationSettingsSchema,
  SubmissionsSettingsSchema,
  AdsSettingsSchema,
  ConsentSettingsSchema,
  DEVELOPER_TERMS_PAGE_SLUG,
  type PublicSettings,
  type SaveSettingsBody,
  type SettingsGroup,
  type ValidationIssue,
} from '@zappyo/validation';
import type { Logger } from 'pino';
import { z } from 'zod';

import type { AuditAction, AuditLog, JsonObject } from '../../common/audit/index.js';
import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import type { Cache } from '../../common/cache/cache.js';
import { CACHED_READS } from '../../common/cache/cached-reads.js';
import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import type { SecretBox } from '../../common/crypto/index.js';
import { ConflictError, NotFoundError, ValidationError } from '../../common/errors/index.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { Clock } from '../../common/time/clock.js';
import { tagsForSettingsChange } from './settings.cache-tags.js';
import type { SettingsGroupDefinition, SettingsGroupDefinitions } from './settings.groups.js';
import type { SettingsRepository, SiteSettingRow } from './settings.repository.js';

const StoredValuesSchema = z.record(z.string(), z.unknown());
const StoredSecretsSchema = z.record(z.string(), z.string());
/** Values that passed a group schema are plain JSON; this gives them the JSON type Prisma takes. */
const JsonObjectSchema: z.ZodType<JsonObject> = z.record(z.string(), z.json());

/**
 * How a module that saves a group through its own route names the change in the audit log (the ads
 * switch is `ads.switched_off`, not `settings.updated`). `details` are added to the usual before and after.
 */
export interface SettingsAuditEntry {
  action: AuditAction;
  summary: string;
  details?: Record<string, unknown>;
}

export interface SettingsService {
  /** Every group, in the registry's order. */
  listGroups(): Promise<SettingsGroup[]>;
  getGroup(group: string): Promise<SettingsGroup>;
  saveGroup(
    actor: AdminSessionContext,
    group: string,
    body: SaveSettingsBody,
    context: RequestContext,
    auditAs?: SettingsAuditEntry,
  ): Promise<SettingsGroup>;
  /** What the website may see. Cached. */
  publicSettings(): Promise<PublicSettings>;
}

export interface SettingsServiceDependencies {
  database: DatabaseClient;
  repository: SettingsRepository;
  groups: SettingsGroupDefinitions;
  secretBox: SecretBox;
  audit: AuditLog;
  cache: Cache;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate'>;
  publicUrls: Pick<PublicUrls, 'media'>;
  logger: Logger;
  clock: Clock;
}

function staleUpdate(): ConflictError {
  return new ConflictError(
    'STALE_UPDATE',
    'Someone else saved these settings. Reload and try again.',
  );
}

function invalidValues(issues: ValidationIssue[]): ValidationError {
  return new ValidationError('VALIDATION_ERROR', 'Some settings are not valid.', issues);
}

export function createSettingsService({
  database,
  repository,
  groups,
  secretBox,
  audit,
  cache,
  cacheInvalidator,
  publicUrls,
  logger,
  clock,
}: SettingsServiceDependencies): SettingsService {
  function definitionOf(group: string): SettingsGroupDefinition {
    const definition = groups.get(group);
    if (definition === undefined) {
      throw new NotFoundError('NOT_FOUND', 'This settings group does not exist.');
    }
    return definition;
  }

  /**
   * The stored values on top of the defaults, so a field added to a schema later reads as its default.
   * Stored values that no longer pass the schema are logged and replaced by the defaults.
   */
  function valuesOf(
    definition: SettingsGroupDefinition,
    row: SiteSettingRow | null,
  ): Record<string, unknown> {
    if (row === null) {
      return { ...definition.defaults };
    }
    const stored = StoredValuesSchema.safeParse(row.value);
    const parsed = definition.schema.safeParse({
      ...definition.defaults,
      ...(stored.success ? stored.data : {}),
    });
    if (parsed.success) {
      return parsed.data;
    }
    logger.warn(
      { group: definition.key, fields: parsed.error.issues.map((issue) => issue.path.join('.')) },
      'stored settings do not match the group schema; using the defaults',
    );
    return { ...definition.defaults };
  }

  function secretsOf(row: SiteSettingRow | null): Record<string, string> {
    if (row?.secretValueEncrypted === null || row?.secretValueEncrypted === undefined) {
      return {};
    }
    return StoredSecretsSchema.parse(JSON.parse(secretBox.decryptSecret(row.secretValueEncrypted)));
  }

  function toGroup(definition: SettingsGroupDefinition, row: SiteSettingRow | null): SettingsGroup {
    const stored = secretsOf(row);
    return {
      group: definition.key,
      values: valuesOf(definition, row),
      secrets: Object.fromEntries(
        definition.secretFields.map((name) => [name, { isSet: stored[name] !== undefined }]),
      ),
      updatedAt: row?.updatedAt.toISOString() ?? null,
    };
  }

  function checkSecretNames(
    definition: SettingsGroupDefinition,
    secrets: SaveSettingsBody['secrets'],
  ): void {
    const unknown = Object.keys(secrets ?? {}).filter(
      (name) => !definition.secretFields.includes(name),
    );
    if (unknown.length > 0) {
      throw invalidValues(
        unknown.map((name) => ({
          path: `secrets.${name}`,
          message: 'This settings group has no secret with this name.',
        })),
      );
    }
  }

  /** The secrets after the save, and the names whose value changed. */
  function applySecretChanges(
    current: Record<string, string>,
    changes: NonNullable<SaveSettingsBody['secrets']>,
  ): { next: Record<string, string>; changed: string[] } {
    const next = { ...current };
    const changed: string[] = [];
    for (const [name, value] of Object.entries(changes)) {
      if (value === null) {
        if (name in next) {
          delete next[name];
          changed.push(name);
        }
      } else if (next[name] !== value) {
        next[name] = value;
        changed.push(name);
      }
    }
    return { next, changed };
  }

  async function buildPublicSettings(): Promise<PublicSettings> {
    const rows = await repository.findAll(database);
    const read = (group: string): Record<string, unknown> =>
      valuesOf(definitionOf(group), rows.find((row) => row.groupKey === group) ?? null);
    const general = GeneralSettingsSchema.parse(read('general'));
    const branding = BrandingSettingsSchema.parse(read('branding'));
    const maintenance = MaintenanceSettingsSchema.parse(read('maintenance'));
    const games = GamesSettingsSchema.parse(read('games'));
    const registration = RegistrationSettingsSchema.parse(read('registration'));
    const submissions = SubmissionsSettingsSchema.parse(read('submissions'));
    const developerTerms = submissions.isOpen
      ? await database.contentPage.findFirst({
          where: {
            slug: DEVELOPER_TERMS_PAGE_SLUG,
            status: 'PUBLISHED',
            publishedAt: { not: null },
            deletedAt: null,
          },
          select: { id: true },
        })
      : null;
    const ads = AdsSettingsSchema.parse(read('ads'));
    const consent = ConsentSettingsSchema.parse(read('consent'));
    const analytics = AnalyticsSettingsSchema.parse(read('analytics'));
    const features = FeaturesSettingsSchema.parse(read('features'));
    // The providers whose scripts may load: none while ads are off or in test mode (which loads no
    // provider script). Internal promotions load no script, so they never widen the policy.
    const scriptProviders =
      ads.adsEnabled && !ads.testMode
        ? await database.adProvider.findMany({
            where: { isEnabled: true, key: { not: 'internal_promo' } },
            select: { key: true },
            orderBy: { key: 'asc' },
          })
        : [];
    const mediaUrl = (key: string | null): string | null =>
      key === null ? null : publicUrls.media(key);
    return {
      siteName: general.siteName,
      tagline: general.tagline,
      defaultTheme: general.defaultTheme,
      accent: general.accent,
      branding: {
        logoUrl: mediaUrl(branding.logoKey),
        iconUrl: mediaUrl(branding.iconKey),
        faviconUrl: mediaUrl(branding.faviconKey),
      },
      maintenance: {
        isEnabled: maintenance.isEnabled,
        message: maintenance.message,
        retryAfterSeconds: maintenance.retryAfterSeconds,
      },
      trustedExternalDomains: games.trustedExternalDomains,
      registrationOpen: registration.isOpen,
      submissionsOpen: developerTerms !== null,
      adSources: {
        providers: scriptProviders.map((provider) => provider.key),
        consentTool: consent.tool,
      },
      analyticsCollecting: analytics.isCollecting,
      googleAnalyticsMeasurementId:
        analytics.googleAnalyticsMeasurementId === ''
          ? null
          : analytics.googleAnalyticsMeasurementId,
      features: {
        ratings: features.ratings,
        favorites: features.favorites,
        gameReports: features.gameReports,
      },
    };
  }

  return {
    async listGroups() {
      const rows = await repository.findAll(database);
      return [...groups.values()].map((definition) =>
        toGroup(definition, rows.find((row) => row.groupKey === definition.key) ?? null),
      );
    },

    async getGroup(group) {
      const definition = definitionOf(group);
      return toGroup(definition, await repository.findByGroup(database, definition.key));
    },

    async saveGroup(actor, group, { values, secrets, updatedAt }, context, auditAs) {
      const definition = definitionOf(group);
      const parsed = definition.schema.safeParse(values);
      if (!parsed.success) {
        throw invalidValues(
          parsed.error.issues.map((issue) => ({
            path: ['values', ...issue.path.map(String)].join('.'),
            message: issue.message,
          })),
        );
      }
      checkSecretNames(definition, secrets);

      const saved = await runInTransaction(database, async (transaction) => {
        const current = await repository.findByGroup(transaction, definition.key);
        if ((current?.updatedAt.toISOString() ?? null) !== updatedAt) {
          throw staleUpdate();
        }
        const { next, changed } = applySecretChanges(secretsOf(current), secrets ?? {});
        const change = {
          value: JsonObjectSchema.parse(parsed.data),
          secretValueEncrypted:
            Object.keys(next).length === 0 ? null : secretBox.encryptSecret(JSON.stringify(next)),
          updatedByAdminId: actor.adminUserId,
        };
        const now = clock.now();
        let row: SiteSettingRow | null;
        if (current === null) {
          try {
            row = await repository.create(transaction, definition.key, change, now);
          } catch (error) {
            if (isUniqueConstraintError(error)) {
              throw staleUpdate();
            }
            throw error;
          }
        } else {
          row = await repository.update(
            transaction,
            definition.key,
            change,
            current.updatedAt,
            now,
          );
        }
        if (row === null) {
          throw staleUpdate();
        }
        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: auditAs?.action ?? 'settings.updated',
            entityType: 'settings',
            entityId: definition.key,
            summary: auditAs?.summary ?? `Saved the ${definition.key} settings`,
            details: {
              before: valuesOf(definition, current),
              after: parsed.data,
              // Only names: secret values never reach the audit log.
              encryptedFieldsChanged: changed,
              ...auditAs?.details,
            },
            context,
          },
          transaction,
        );
        return row;
      });

      // Every group's tags include `settings`, which clears the cached public settings too.
      await cacheInvalidator.invalidate(tagsForSettingsChange(definition.key), context);
      return toGroup(definition, saved);
    },

    async publicSettings() {
      const { name, group, ttlSeconds } = CACHED_READS.publicSettings;
      return cache.getOrLoad(
        name,
        { group, ttlSeconds, schema: PublicSettingsSchema },
        buildPublicSettings,
      );
    },
  };
}
