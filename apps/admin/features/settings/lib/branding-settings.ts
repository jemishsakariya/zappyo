import {
  MediaAssetSummarySchema,
  ValidationIssueSchema,
  type AdminBrandingSettings,
  type SaveAdminBrandingSettingsBody,
} from '@zappyo/validation';
import { z } from 'zod';

import { ApiError, isApiError } from '@/services/api-error';

/*
 * The Branding settings screen (P7-AD-07, settings group `branding`): the logo, the square icon and the
 * favicon, chosen with the media picker. Like the SEO settings (decision 0026) the panel speaks media ids
 * (`GET` and `PUT /branding/settings`); the API keeps the storage keys.
 */

export const BrandingFormSchema = z.object({
  logo: MediaAssetSummarySchema.nullable(),
  icon: MediaAssetSummarySchema.nullable(),
  favicon: MediaAssetSummarySchema.nullable(),
});
export type BrandingValues = z.input<typeof BrandingFormSchema>;
export type BrandingOutput = z.output<typeof BrandingFormSchema>;

/** The form's values for the saved group: the chosen images, to show them. */
export function brandingValuesOf(loaded: AdminBrandingSettings): BrandingValues {
  return { logo: loaded.logo, icon: loaded.icon, favicon: loaded.favicon };
}

/** The save body: each chosen image's id, from the version the form loaded. */
export function brandingBody(
  values: BrandingOutput,
  updatedAt: string | null,
): SaveAdminBrandingSettingsBody {
  return {
    values: {
      logoMediaId: values.logo?.id ?? null,
      iconMediaId: values.icon?.id ?? null,
      faviconMediaId: values.favicon?.id ?? null,
    },
    updatedAt,
  };
}

const FORM_FIELDS: Readonly<Record<string, string>> = {
  logoMediaId: 'logo',
  iconMediaId: 'icon',
  faviconMediaId: 'favicon',
};

/** A `400` is given back with the form's field names, so a refused image's message lands on its field. */
export function withBrandingFieldNames(error: unknown): unknown {
  if (!isApiError(error, 'VALIDATION_ERROR')) {
    return error;
  }
  const issues = z.array(ValidationIssueSchema).safeParse(error.details);
  if (!issues.success) {
    return error;
  }
  return new ApiError({
    status: error.status,
    code: error.code,
    message: error.message,
    requestId: error.requestId,
    details: issues.data.map((issue) => {
      const field = issue.path.replace(/^values\./, '');
      return { ...issue, path: FORM_FIELDS[field] ?? field };
    }),
  });
}
