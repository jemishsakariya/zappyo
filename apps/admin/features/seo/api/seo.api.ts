import {
  AdminSeoMetadataSchema,
  AdminSeoSettingsSchema,
  SitemapIndexSchema,
  type AdminSeoMetadata,
  type AdminSeoSettings,
  type SaveAdminSeoSettingsBody,
  type SaveSeoMetadataBody,
  type SeoMetadataTarget,
  type SitemapIndex,
} from '@zappyo/validation';

import { apiClient } from '@/services/api-client';

/*
 * Plain calls to the SEO routes (kyp/backend/api-design.md, seo). No React here: the hooks that cache them
 * are in seo.queries.ts. An item's SEO fields need `seo.manage` or the item's own edit permission
 * (decision 0025 point 2); the API checks it. The settings need `seo.manage`.
 */

function metadataPath(target: SeoMetadataTarget, entityId: string): string {
  return `/seo/metadata/${target}/${encodeURIComponent(entityId)}`;
}

/** `GET /seo/metadata/:type/:id`: one page's SEO fields, its index switch and the values it gets now. */
export function getSeoMetadata(
  target: SeoMetadataTarget,
  entityId: string,
  signal?: AbortSignal,
): Promise<AdminSeoMetadata> {
  return apiClient.get(metadataPath(target, entityId), AdminSeoMetadataSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/**
 * `PUT /seo/metadata/:type/:id`: every field of the card with the `updatedAt` it loaded (`null` while the
 * page has no SEO fields of its own yet; `409 STALE_UPDATE` when someone saved in between).
 */
export function saveSeoMetadata(
  target: SeoMetadataTarget,
  entityId: string,
  body: SaveSeoMetadataBody,
): Promise<AdminSeoMetadata> {
  return apiClient.send('PUT', metadataPath(target, entityId), AdminSeoMetadataSchema, { body });
}

/**
 * `GET /seo/settings`: the `seo` group, with the default social image as a media asset (decision 0026) and
 * the site name and tagline the title templates fill.
 */
export function getSeoSettings(signal?: AbortSignal): Promise<AdminSeoSettings> {
  return apiClient.get('/seo/settings', AdminSeoSettingsSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `PUT /seo/settings`: the whole group, from the `updatedAt` the form loaded (`409 STALE_UPDATE`). */
export function saveSeoSettings(body: SaveAdminSeoSettingsBody): Promise<AdminSeoSettings> {
  return apiClient.send('PUT', '/seo/settings', AdminSeoSettingsSchema, { body });
}

/** `GET /seo/sitemap`: each sitemap with its URL count, files and latest change, as the website reads it now. */
export function getSitemapStatus(signal?: AbortSignal): Promise<SitemapIndex> {
  return apiClient.get('/seo/sitemap', SitemapIndexSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}
