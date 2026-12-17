/**
 * The admin branding settings (P7-AD-07, decision 0030 section 7): like the SEO settings (decision 0026),
 * the admin panel speaks media ids and the API keeps the storage keys of the `branding` group. The stored
 * group, `/v1/admin/settings/branding` and the public branding URLs do not change.
 *
 * `GET /v1/admin/branding/settings` answers `AdminBrandingSettingsSchema`; `PUT` takes
 * `SaveAdminBrandingSettingsBodySchema`, stores the key of each chosen image's main variant, and refuses an
 * image that is missing, deleted, not an image or not processed on `values.<field>MediaId`. Both need
 * `settings.manage`.
 */
import { z } from 'zod';

import { IdSchema } from '../common/ids.js';
import { MediaAssetSummarySchema } from '../media/media.schemas.js';

/** The `branding` group's values with a media id in place of each storage key. */
export const AdminBrandingSettingsValuesSchema = z.strictObject({
  /** The full logo. One file serves both themes. */
  logoMediaId: IdSchema.nullable(),
  /** The square icon (app icon, social image fallback). */
  iconMediaId: IdSchema.nullable(),
  faviconMediaId: IdSchema.nullable(),
});

/** `GET /v1/admin/branding/settings` and the answer of its `PUT`. */
export const AdminBrandingSettingsSchema = z.object({
  values: AdminBrandingSettingsValuesSchema,
  /** The chosen images, to show in the form; `null` when none is set or its image is gone. */
  logo: MediaAssetSummarySchema.nullable(),
  icon: MediaAssetSummarySchema.nullable(),
  favicon: MediaAssetSummarySchema.nullable(),
  /** When the group was last saved; `null` while it never was. */
  updatedAt: z.iso.datetime().nullable(),
});

/** `PUT /v1/admin/branding/settings`: the whole group, from the `updatedAt` the form loaded. */
export const SaveAdminBrandingSettingsBodySchema = z.strictObject({
  values: AdminBrandingSettingsValuesSchema,
  updatedAt: z.iso.datetime().nullable(),
});

export type AdminBrandingSettingsValues = z.infer<typeof AdminBrandingSettingsValuesSchema>;
export type AdminBrandingSettings = z.infer<typeof AdminBrandingSettingsSchema>;
export type SaveAdminBrandingSettingsBody = z.infer<typeof SaveAdminBrandingSettingsBodySchema>;
