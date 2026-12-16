/**
 * The SEO admin service (P4-BE-02, decision 0025 point 2): one item's SEO fields, read and saved through
 * `/v1/admin/seo/metadata/{entityType}/{entityId}`, and the `seo` settings group through
 * `/v1/admin/seo/settings`.
 *
 * Rules:
 * - Reading or saving an item's fields needs `seo.manage` or the item's own edit permission
 *   (`SEO_EDIT_PERMISSIONS`); fixed pages need `seo.manage`. The route only checks the session, so the
 *   check is here, as for the media and tag lists.
 * - The same save holds the item's own index switch and a game's `SOCIAL` image, so an SEO manager never
 *   needs the item's own editor.
 * - A save sends the `updatedAt` of the overrides it loaded (`null` while none exist); someone else's save
 *   in between is refused with `STALE_UPDATE`.
 * - Every save is audit-logged and refreshes the website pages that show the values.
 * - The settings group keeps the default social image as a storage key (decision 0004); the admin panel
 *   reads and sends a media id instead, and never sees the key (decision 0026).
 */
import {
  isUniqueConstraintError,
  runInTransaction,
  type DatabaseClient,
  type Transaction,
} from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';
import {
  SeoSettingsSchema,
  StructuredDataSettingsSchema,
  type AdminSeoMetadata,
  type AdminSeoSettings,
  type SaveAdminSeoSettingsBody,
  type SaveSeoMetadataBody,
  type SeoMetadataTarget,
  type SettingsGroup,
  type ValidationIssue,
} from '@zappyo/validation';

import type { AuditLog } from '../../common/audit/index.js';
import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import type { CacheInvalidator } from '../../common/cache/cache-invalidator.js';
import { runGameChange } from '../../common/catalogue/game-cache-tags.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../common/errors/index.js';
import type { RequestContext } from '../../common/http/request-context.js';
import { mainKeyOf, toMediaAssetSummary } from '../../common/media/media-urls.js';
import type { SettingsService } from '../settings/index.js';
import { tagsForSeoSave } from './seo.cache-tags.js';
import {
  loadSeoItem,
  saveGameSocialImage,
  saveItemIndexable,
  SEO_EDIT_PERMISSIONS,
  seoOwnerOf,
  type SeoItem,
} from './seo.items.js';
import type {
  SeoOverrideRow,
  SeoOverrideValues,
  SeoOwner,
  SeoRepository,
} from './seo.repository.js';
import { overridesOf, type SeoResolver } from './seo.resolver.js';
import { buildPublicSeo, seoWarnings } from './seo.rules.js';

export interface SeoService {
  getMetadata(
    actor: AdminSessionContext,
    target: SeoMetadataTarget,
    entityId: string,
  ): Promise<AdminSeoMetadata>;
  saveMetadata(
    actor: AdminSessionContext,
    target: SeoMetadataTarget,
    entityId: string,
    body: SaveSeoMetadataBody,
    context: RequestContext,
  ): Promise<AdminSeoMetadata>;
  getSettings(): Promise<AdminSeoSettings>;
  saveSettings(
    actor: AdminSessionContext,
    body: SaveAdminSeoSettingsBody,
    context: RequestContext,
  ): Promise<AdminSeoSettings>;
}

export interface SeoServiceDependencies {
  database: DatabaseClient;
  repository: SeoRepository;
  resolver: SeoResolver;
  settings: Pick<SettingsService, 'getGroup' | 'saveGroup'>;
  audit: AuditLog;
  cacheInvalidator: Pick<CacheInvalidator, 'invalidate'>;
  publicUrls: Pick<PublicUrls, 'media'>;
}

const NOT_FOUND_MESSAGE = 'This page does not exist.';

function staleUpdate(): ConflictError {
  return new ConflictError(
    'STALE_UPDATE',
    'Someone else saved these SEO fields. Reload and try again.',
  );
}

function invalidBody(issues: ValidationIssue[]): ValidationError {
  return new ValidationError('VALIDATION_ERROR', 'Some SEO fields are not valid.', issues);
}

/** Empty text means "use the default", stored as `null`. */
function textOrNull(value: string | null): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
}

function valuesOf(body: SaveSeoMetadataBody): SeoOverrideValues {
  return {
    metaTitle: textOrNull(body.metaTitle),
    metaDescription: textOrNull(body.metaDescription),
    canonicalPath: textOrNull(body.canonicalPath),
    ogTitle: textOrNull(body.ogTitle),
    ogDescription: textOrNull(body.ogDescription),
    ogImageMediaId: body.ogImageMediaId,
    structuredDataSettings: body.structuredData,
  };
}

export function createSeoService({
  database,
  repository,
  resolver,
  settings,
  audit,
  cacheInvalidator,
  publicUrls,
}: SeoServiceDependencies): SeoService {
  function requireAccess(actor: AdminSessionContext, target: SeoMetadataTarget): void {
    const itemPermission = SEO_EDIT_PERMISSIONS[target];
    const allowed =
      actor.permissions.includes('seo.manage') ||
      (itemPermission !== null && actor.permissions.includes(itemPermission));
    if (!allowed) {
      throw new ForbiddenError('FORBIDDEN', 'You do not have permission to do this.');
    }
  }

  function requireOwner(target: SeoMetadataTarget, entityId: string): SeoOwner {
    const owner = seoOwnerOf(target, entityId);
    if (owner === null) {
      throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
    }
    return owner;
  }

  /** Fields that do not apply to this kind of page are refused, not ignored. */
  function checkFieldsFor(target: SeoMetadataTarget, body: SaveSeoMetadataBody): void {
    const issues: ValidationIssue[] = [];
    if (target === 'static-route' && body.isIndexable !== undefined) {
      issues.push({ path: 'isIndexable', message: 'Fixed pages are always indexable.' });
    }
    if (target !== 'game' && body.socialImageMediaId !== undefined) {
      issues.push({ path: 'socialImageMediaId', message: 'Only games have a social image.' });
    }
    if (issues.length > 0) {
      throw invalidBody(issues);
    }
  }

  async function requireImage(
    client: Transaction,
    mediaAssetId: string | null | undefined,
    path: string,
  ): Promise<void> {
    if (mediaAssetId === null || mediaAssetId === undefined) {
      return;
    }
    if ((await repository.findImage(client, mediaAssetId)) === null) {
      throw invalidBody([{ path, message: 'Choose an image from the media library.' }]);
    }
  }

  async function present(
    target: SeoMetadataTarget,
    entityId: string,
    item: SeoItem,
    row: SeoOverrideRow | null,
  ): Promise<AdminSeoMetadata> {
    const site = await resolver.site();
    const overrides = overridesOf(row, publicUrls);
    const ogImage = row?.ogImageMedia?.deletedAt === null ? row.ogImageMedia : null;
    const structured = StructuredDataSettingsSchema.safeParse(row?.structuredDataSettings);
    return {
      entityType: target,
      entityId,
      label: item.label,
      path: item.subject.path,
      metaTitle: row?.metaTitle ?? null,
      metaDescription: row?.metaDescription ?? null,
      canonicalPath: row?.canonicalPath ?? null,
      ogTitle: row?.ogTitle ?? null,
      ogDescription: row?.ogDescription ?? null,
      ogImage: ogImage === null ? null : toMediaAssetSummary(ogImage, publicUrls),
      structuredData: structured.success ? structured.data : { disabledTypes: [] },
      isIndexable: item.isIndexable,
      socialImage:
        item.socialImage === null ? null : toMediaAssetSummary(item.socialImage, publicUrls),
      preview: buildPublicSeo(item.subject, overrides, site),
      defaults: buildPublicSeo(item.subject, null, site),
      warnings: seoWarnings(item.subject, overrides, site),
      updatedAt: row?.updatedAt.toISOString() ?? null,
    };
  }

  /** The group with its media key turned into the image it belongs to. */
  async function presentSettings(group: SettingsGroup): Promise<AdminSeoSettings> {
    const { defaultSocialImageKey, ...values } = SeoSettingsSchema.parse(group.values);
    const [image, site] = await Promise.all([
      defaultSocialImageKey === null
        ? null
        : repository.findImageByKey(database, defaultSocialImageKey),
      resolver.site(),
    ]);
    return {
      values: { ...values, defaultSocialImageMediaId: image?.id ?? null },
      defaultSocialImage: image === null ? null : toMediaAssetSummary(image, publicUrls),
      site: { siteName: site.siteName, tagline: site.tagline },
      updatedAt: group.updatedAt,
    };
  }

  /** The key to keep for the chosen image: its widest WebP variant. An image not processed yet is refused. */
  async function socialImageKeyOf(mediaAssetId: string | null): Promise<string | null> {
    if (mediaAssetId === null) {
      return null;
    }
    const image = await repository.findImage(database, mediaAssetId);
    const key = image === null || image.status !== 'READY' ? null : mainKeyOf(image);
    if (key === null) {
      throw invalidBody([
        {
          path: 'values.defaultSocialImageMediaId',
          message: 'Choose a processed image from the media library.',
        },
      ]);
    }
    return key;
  }

  async function read(
    target: SeoMetadataTarget,
    entityId: string,
    owner: SeoOwner,
  ): Promise<AdminSeoMetadata> {
    const seoSettings = await resolver.settings();
    const [item, row] = await Promise.all([
      loadSeoItem(database, owner, seoSettings, publicUrls),
      repository.findOverride(database, owner),
    ]);
    if (item === null) {
      throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
    }
    return present(target, entityId, item, row);
  }

  return {
    async getMetadata(actor, target, entityId) {
      requireAccess(actor, target);
      return read(target, entityId, requireOwner(target, entityId));
    },

    async saveMetadata(actor, target, entityId, body, context) {
      requireAccess(actor, target);
      const owner = requireOwner(target, entityId);
      checkFieldsFor(target, body);
      const seoSettings = await resolver.settings();

      const work = async (transaction: Transaction) => {
        const item = await loadSeoItem(transaction, owner, seoSettings, publicUrls);
        if (item === null) {
          throw new NotFoundError('NOT_FOUND', NOT_FOUND_MESSAGE);
        }
        const current = await repository.findOverride(transaction, owner);
        if ((current?.updatedAt.toISOString() ?? null) !== body.updatedAt) {
          throw staleUpdate();
        }
        await requireImage(transaction, body.ogImageMediaId, 'ogImageMediaId');
        await requireImage(transaction, body.socialImageMediaId, 'socialImageMediaId');

        const values = valuesOf(body);
        let saved: SeoOverrideRow | null;
        if (current === null) {
          try {
            saved = await repository.createOverride(transaction, owner, values);
          } catch (error) {
            if (isUniqueConstraintError(error)) {
              throw staleUpdate();
            }
            throw error;
          }
        } else {
          saved = await repository.updateOverride(
            transaction,
            current.id,
            current.updatedAt,
            values,
          );
        }
        if (saved === null) {
          throw staleUpdate();
        }

        const indexChanged =
          owner.entityType !== 'STATIC_ROUTE' &&
          body.isIndexable !== undefined &&
          body.isIndexable !== item.isIndexable;
        if (owner.entityType !== 'STATIC_ROUTE' && body.isIndexable !== undefined && indexChanged) {
          await saveItemIndexable(transaction, owner, body.isIndexable);
        }
        if (owner.entityType === 'GAME' && body.socialImageMediaId !== undefined) {
          await saveGameSocialImage(transaction, owner.entityId, body.socialImageMediaId);
        }

        await audit.record(
          {
            adminUserId: actor.adminUserId,
            action: 'seo.metadata_saved',
            entityType: target,
            entityId,
            summary: `Saved the SEO fields of “${item.label}”`,
            details: {
              before: current === null ? null : auditSnapshot(current),
              after: { ...values },
              ...(indexChanged ? { isIndexable: body.isIndexable } : {}),
              ...(body.socialImageMediaId === undefined
                ? {}
                : { socialImageMediaId: body.socialImageMediaId }),
            },
            context,
          },
          transaction,
        );
        return { item, indexChanged };
      };

      // A game's page tag depends on whether the public sees it; `runGameChange` works that out.
      const { item, indexChanged } =
        owner.entityType === 'GAME'
          ? await runGameChange(
              { database, cacheInvalidator },
              [owner.entityId],
              'page',
              context,
              work,
            )
          : await runInTransaction(database, work);
      const tags = tagsForSeoSave({
        entityType: owner.entityType,
        slug: item.slug,
        isPublished: item.isPublished,
        indexChanged,
      });
      if (tags.length > 0) {
        await cacheInvalidator.invalidate(tags, context);
      }
      return read(target, entityId, owner);
    },

    async getSettings() {
      return presentSettings(await settings.getGroup('seo'));
    },

    async saveSettings(actor, body, context) {
      const { defaultSocialImageMediaId, ...values } = body.values;
      const defaultSocialImageKey = await socialImageKeyOf(defaultSocialImageMediaId);
      const saved = await settings.saveGroup(
        actor,
        'seo',
        { values: { ...values, defaultSocialImageKey }, updatedAt: body.updatedAt },
        context,
      );
      return presentSettings(saved);
    },
  };
}

/** The stored overrides, for the audit entry's "before". */
function auditSnapshot(row: SeoOverrideRow): SeoOverrideValues {
  const structured = StructuredDataSettingsSchema.safeParse(row.structuredDataSettings);
  return {
    metaTitle: row.metaTitle,
    metaDescription: row.metaDescription,
    canonicalPath: row.canonicalPath,
    ogTitle: row.ogTitle,
    ogDescription: row.ogDescription,
    ogImageMediaId: row.ogImageMediaId,
    structuredDataSettings: structured.success ? structured.data : { disabledTypes: [] },
  };
}
