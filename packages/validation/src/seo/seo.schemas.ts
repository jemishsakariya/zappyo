/**
 * SEO resources (kyp/backend/api-design.md, seo; decision 0025): the `seo` block of public item responses,
 * the public SEO settings, and the admin route that saves one item's SEO fields.
 *
 * The API merges an item's overrides over the `seo` settings and returns the final values, so the website
 * applies no rules of its own (kyp/frontend/seo.md sections 2 and 6).
 */
import { z } from 'zod';

import { IdSchema } from '../common/ids.js';
import { MediaAssetSummarySchema } from '../media/media.schemas.js';
import { SeoSettingsSchema } from '../settings/settings.schemas.js';

/** The structured-data types an admin may turn off for one item (kyp/frontend/seo.md section 7). */
export const STRUCTURED_DATA_TYPES = [
  'VideoGame',
  'AggregateRating',
  'FAQPage',
  'BreadcrumbList',
  'BlogPosting',
] as const;
export const StructuredDataTypeSchema = z.enum(STRUCTURED_DATA_TYPES);

/** Stored in `seo_metadata.structured_data_settings`. Every type is on unless listed here. */
export const StructuredDataSettingsSchema = z.strictObject({
  disabledTypes: z
    .array(StructuredDataTypeSchema)
    .max(STRUCTURED_DATA_TYPES.length)
    .refine((types) => new Set(types).size === types.length, {
      message: 'Each type may appear once.',
    }),
});

/** The fixed pages with SEO fields of their own (`seo_metadata.route_key`). */
export const STATIC_SEO_ROUTE_KEYS = [
  'home',
  'games',
  'new-games',
  'popular-games',
  'trending-games',
  'faq',
  'blog',
  'contact-us',
  'submit-game',
] as const;
export const StaticSeoRouteKeySchema = z.enum(STATIC_SEO_ROUTE_KEYS);

/** The final SEO values of one public page. */
export const PublicSeoSchema = z.object({
  /** The whole `<title>`, template applied: the website sets it as an absolute title. */
  title: z.string(),
  description: z.string(),
  /** A path on the site (`/games/slug`); the website puts the canonical origin in front. */
  canonicalPath: z.string(),
  /** Whether search engines may index the page: the item's switch and the page-type rules together. */
  isIndexable: z.boolean(),
  ogTitle: z.string(),
  ogDescription: z.string(),
  /** The page's sharing image, else the item's own image, else the default social image; or `null`. */
  ogImageUrl: z.url().nullable(),
  /** Structured-data types this page must leave out. */
  disabledStructuredData: z.array(StructuredDataTypeSchema),
});

/**
 * `GET /v1/seo/settings`: what the website needs on every page, and the SEO values of the fixed pages.
 * Verification values are empty when unset.
 */
export const PublicSeoSettingsSchema = z.object({
  /** `null`: the website's own address. */
  canonicalOrigin: z.string().nullable(),
  googleSiteVerification: z.string(),
  bingSiteVerification: z.string(),
  defaultSocialImageUrl: z.url().nullable(),
  staticRoutes: z.record(StaticSeoRouteKeySchema, PublicSeoSchema),
});

// ── Admin: one item's SEO fields ──────────────────────────────────────────────────────────────────────

/** The `{entityType}` of `/v1/admin/seo/metadata/{entityType}/{entityId}`. */
export const SEO_METADATA_TARGETS = [
  'game',
  'category',
  'tag',
  'collection',
  'page',
  'blog-post',
  'static-route',
] as const;
export const SeoMetadataTargetSchema = z.enum(SEO_METADATA_TARGETS);
export type SeoMetadataTarget = z.infer<typeof SeoMetadataTargetSchema>;

/** `{entityId}` is the item's id, or the route key for `static-route`. */
export const SeoMetadataParamsSchema = z.object({
  entityType: SeoMetadataTargetSchema,
  entityId: z.string().min(1).max(80),
});

/** A path on this site, never a full URL (decision 0025 point 1). */
export const CanonicalPathSchema = z
  .string()
  .trim()
  .max(300)
  .regex(/^\/(?!\/)[^\s?#]*$/, 'Use a path on this site, such as /games/my-game.');

const OverrideText = (max: number) => z.string().trim().max(max).nullable();

/**
 * `PUT /v1/admin/seo/metadata/{entityType}/{entityId}`. Text fields left empty (or `null`) fall back to the
 * defaults. `isIndexable` is the item's own switch (not for fixed pages); `socialImageMediaId` is a game's
 * `SOCIAL` image (games only). `updatedAt` is the one the form loaded (`null` while no override exists).
 */
export const SaveSeoMetadataBodySchema = z.strictObject({
  metaTitle: OverrideText(200),
  metaDescription: OverrideText(500),
  canonicalPath: CanonicalPathSchema.nullable(),
  ogTitle: OverrideText(200),
  ogDescription: OverrideText(500),
  ogImageMediaId: IdSchema.nullable(),
  structuredData: StructuredDataSettingsSchema,
  isIndexable: z.boolean().optional(),
  socialImageMediaId: IdSchema.nullable().optional(),
  updatedAt: z.iso.datetime().nullable(),
});

export const SEO_WARNING_CODES = [
  'TITLE_TOO_LONG',
  'DESCRIPTION_TOO_LONG',
  'DESCRIPTION_TOO_SHORT',
] as const;

/** Advice shown under the form; it never blocks a save. */
export const SeoWarningSchema = z.object({
  code: z.enum(SEO_WARNING_CODES),
  message: z.string(),
});

/** One item's SEO fields as the admin form reads them, with the values the public would get. */
export const AdminSeoMetadataSchema = z.object({
  entityType: SeoMetadataTargetSchema,
  entityId: z.string(),
  /** The item's title or name, for the form's heading. */
  label: z.string(),
  /** The item's own path. */
  path: z.string(),
  metaTitle: z.string().nullable(),
  metaDescription: z.string().nullable(),
  canonicalPath: z.string().nullable(),
  ogTitle: z.string().nullable(),
  ogDescription: z.string().nullable(),
  ogImage: MediaAssetSummarySchema.nullable(),
  structuredData: StructuredDataSettingsSchema,
  /** The item's own index switch; `null` for fixed pages, which are always indexable. */
  isIndexable: z.boolean().nullable(),
  /** A game's `SOCIAL` image; `null` for other items. */
  socialImage: MediaAssetSummarySchema.nullable(),
  /** The final values, as the public page would get them now. */
  preview: PublicSeoSchema,
  /**
   * The values the page gets with every field of the form left empty: the title template filled with the
   * item's own title, its own description, else the site default (P4-AD-01: the form's hints and preview).
   */
  defaults: PublicSeoSchema,
  warnings: z.array(SeoWarningSchema),
  /** When the overrides were last saved; `null` while there are none. */
  updatedAt: z.iso.datetime().nullable(),
});

/**
 * The `seo` settings group as the admin panel edits it (`/v1/admin/seo/settings`, decision 0026): the
 * default social image is chosen by its media id; the API keeps the storage key and never sends it.
 */
export const AdminSeoSettingsValuesSchema = SeoSettingsSchema.omit({
  defaultSocialImageKey: true,
}).extend({
  defaultSocialImageMediaId: IdSchema.nullable(),
});

/** `GET /v1/admin/seo/settings` and the answer of its `PUT`. */
export const AdminSeoSettingsSchema = z.object({
  values: AdminSeoSettingsValuesSchema,
  /** The default social image, to show in the form; `null` when none is set. */
  defaultSocialImage: MediaAssetSummarySchema.nullable(),
  /** The site name and tagline the title templates fill, for the form's examples. */
  site: z.object({ siteName: z.string(), tagline: z.string() }),
  /** When the group was last saved; `null` while it never was. */
  updatedAt: z.iso.datetime().nullable(),
});

/** `PUT /v1/admin/seo/settings`: the whole group, from the `updatedAt` the form loaded. */
export const SaveAdminSeoSettingsBodySchema = z.strictObject({
  values: AdminSeoSettingsValuesSchema,
  updatedAt: z.iso.datetime().nullable(),
});

export type StructuredDataType = z.infer<typeof StructuredDataTypeSchema>;
export type StructuredDataSettings = z.infer<typeof StructuredDataSettingsSchema>;
export type StaticSeoRouteKey = z.infer<typeof StaticSeoRouteKeySchema>;
export type PublicSeo = z.infer<typeof PublicSeoSchema>;
export type PublicSeoSettings = z.infer<typeof PublicSeoSettingsSchema>;
export type SaveSeoMetadataBody = z.infer<typeof SaveSeoMetadataBodySchema>;
export type SeoWarning = z.infer<typeof SeoWarningSchema>;
export type AdminSeoMetadata = z.infer<typeof AdminSeoMetadataSchema>;
export type AdminSeoSettingsValues = z.infer<typeof AdminSeoSettingsValuesSchema>;
export type AdminSeoSettings = z.infer<typeof AdminSeoSettingsSchema>;
export type SaveAdminSeoSettingsBody = z.infer<typeof SaveAdminSeoSettingsBodySchema>;
