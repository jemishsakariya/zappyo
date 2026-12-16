import {
  dataOf,
  PreviewPageSchema,
  PublicPageSchema,
  type PreviewPage,
  type PublicPage,
} from '@zappyo/validation';

import { CACHE_LIFETIME_SECONDS, cacheTags } from '@/lib/cache-tags';

import { cachedRead, readItemBySlug } from './catalog-request';
import { readContentPreview, type ContentPreview } from './content-preview';

const PublicPageResponseSchema = dataOf(PublicPageSchema);
const PreviewPageResponseSchema = dataOf(PreviewPageSchema);

/**
 * `GET /v1/pages/{slug}`: a published CMS page, or `null` (not a slug, a draft, unpublished or unknown).
 * Cached under `page:{slug}`, which the API refreshes when the page changes, and `seo`, since its `seo`
 * block uses the SEO settings.
 */
export function getPage(slug: string): Promise<PublicPage | null> {
  return readItemBySlug(slug, async (checked) => {
    const response = await cachedRead(
      `/v1/pages/${encodeURIComponent(checked)}`,
      PublicPageResponseSchema,
      [cacheTags.page(checked), cacheTags.seo()],
      CACHE_LIFETIME_SECONDS.item,
    );
    return response.data;
  });
}

/**
 * `GET /v1/preview/pages/{pageId}?token=`: the page in any status, for the admin panel's Preview. Never
 * cached (`readContentPreview`).
 */
export function getPagePreview(
  pageId: string,
  token: string,
): Promise<ContentPreview<PreviewPage>> {
  return readContentPreview(
    (id) => `/v1/preview/pages/${id}`,
    PreviewPageResponseSchema,
    pageId,
    token,
  );
}
