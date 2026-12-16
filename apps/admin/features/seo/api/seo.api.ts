import {
  AdminSeoMetadataSchema,
  type AdminSeoMetadata,
  type SaveSeoMetadataBody,
  type SeoMetadataTarget,
} from '@zappyo/validation';

import { apiClient } from '@/services/api-client';

/*
 * Plain calls to the SEO routes (kyp/backend/api-design.md, seo). No React here: the hooks that cache them
 * are in seo.queries.ts. An item's SEO fields need `seo.manage` or the item's own edit permission
 * (decision 0025 point 2); the API checks it.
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
