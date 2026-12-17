/**
 * The admin branding settings (P7-AD-07, decision 0030 section 7): the `branding` group read and saved
 * through `/v1/admin/branding/settings` with media ids, as the SEO settings do (decision 0026).
 *
 * Rules:
 * - The group keeps each image as a storage key (decision 0004); the admin panel reads and sends media ids
 *   and never sees a key. A save stores the key of the image's widest WebP variant, the one `mainUrlOf`
 *   shows and the public settings turn into `branding.logoUrl`, `iconUrl` and `faviconUrl`.
 * - An image that is missing, deleted, not an image or not processed is refused on
 *   `values.<field>MediaId`, every refused field at once.
 * - Reading turns each stored key back into its image by the asset's storage prefix; a key whose image is
 *   gone reads as no image.
 * - The settings engine does the rest: the stale check on `updatedAt`, the `settings.updated` audit entry
 *   and the `settings` cache tag, which clears the cached public settings.
 */
import type { DatabaseClient } from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';
import {
  BrandingSettingsSchema,
  type AdminBrandingSettings,
  type AdminBrandingSettingsValues,
  type BrandingSettings,
  type MediaAssetSummary,
  type SaveAdminBrandingSettingsBody,
  type SettingsGroup,
  type ValidationIssue,
} from '@zappyo/validation';

import type { AdminSessionContext } from '../../common/auth/admin-session.js';
import { ValidationError } from '../../common/errors/index.js';
import type { RequestContext } from '../../common/http/request-context.js';
import { mainKeyOf, toMediaAssetSummary } from '../../common/media/media-urls.js';
import type { BrandingImageRow, BrandingRepository } from './settings.branding-repository.js';
import type { SettingsService } from './settings.service.js';

export interface BrandingSettingsService {
  getSettings(): Promise<AdminBrandingSettings>;
  saveSettings(
    actor: AdminSessionContext,
    body: SaveAdminBrandingSettingsBody,
    context: RequestContext,
  ): Promise<AdminBrandingSettings>;
}

export interface BrandingSettingsServiceDependencies {
  database: DatabaseClient;
  repository: BrandingRepository;
  settings: Pick<SettingsService, 'getGroup' | 'saveGroup'>;
  publicUrls: Pick<PublicUrls, 'media'>;
}

export function createBrandingSettingsService({
  database,
  repository,
  settings,
  publicUrls,
}: BrandingSettingsServiceDependencies): BrandingSettingsService {
  async function imageOfKey(key: string | null): Promise<BrandingImageRow | null> {
    return key === null ? null : repository.findImageByKey(database, key);
  }

  /** The group with each media key turned into the image it belongs to. */
  async function present(group: SettingsGroup): Promise<AdminBrandingSettings> {
    const stored = BrandingSettingsSchema.parse(group.values);
    const [logo, icon, favicon] = await Promise.all([
      imageOfKey(stored.logoKey),
      imageOfKey(stored.iconKey),
      imageOfKey(stored.faviconKey),
    ]);
    return {
      values: {
        logoMediaId: logo?.id ?? null,
        iconMediaId: icon?.id ?? null,
        faviconMediaId: favicon?.id ?? null,
      },
      logo: summaryOf(logo),
      icon: summaryOf(icon),
      favicon: summaryOf(favicon),
      updatedAt: group.updatedAt,
    };
  }

  function summaryOf(image: BrandingImageRow | null): MediaAssetSummary | null {
    return image === null ? null : toMediaAssetSummary(image, publicUrls);
  }

  /**
   * The key to keep for each chosen image: its widest WebP variant. Every unusable image is refused at
   * once, each on its own field.
   */
  async function keysOf(values: AdminBrandingSettingsValues): Promise<BrandingSettings> {
    const issues: ValidationIssue[] = [];
    async function keyOf(field: keyof AdminBrandingSettingsValues): Promise<string | null> {
      const mediaAssetId = values[field];
      if (mediaAssetId === null) {
        return null;
      }
      const image = await repository.findImage(database, mediaAssetId);
      const key = image === null || image.status !== 'READY' ? null : mainKeyOf(image);
      if (key === null) {
        issues.push({
          path: `values.${field}`,
          message: 'Choose a processed image from the media library.',
        });
      }
      return key;
    }
    const [logoKey, iconKey, faviconKey] = await Promise.all([
      keyOf('logoMediaId'),
      keyOf('iconMediaId'),
      keyOf('faviconMediaId'),
    ]);
    if (issues.length > 0) {
      throw new ValidationError('VALIDATION_ERROR', 'Some branding images cannot be used.', issues);
    }
    return { logoKey, iconKey, faviconKey };
  }

  return {
    async getSettings() {
      return present(await settings.getGroup('branding'));
    },

    async saveSettings(actor, body, context) {
      const values = await keysOf(body.values);
      const saved = await settings.saveGroup(
        actor,
        'branding',
        { values, updatedAt: body.updatedAt },
        context,
      );
      return present(saved);
    },
  };
}
