import {
  dataOf,
  IdSchema,
  PreviewPageSchema,
  PublicPageSchema,
  type PreviewPage,
  type PublicPage,
} from '@zappyo/validation';

import { CACHE_LIFETIME_SECONDS, cacheTags } from '@/lib/cache-tags';

import { apiRequest } from './api-client';
import { ApiForbiddenError, ApiNotFoundError, ApiValidationError } from './api-errors';
import { cachedRead, readItemBySlug } from './catalog-request';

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

/** What a preview link opens: the page, a link that no longer works, or nothing. */
export type PagePreview =
  { kind: 'page'; page: PreviewPage } | { kind: 'expired' } | { kind: 'not-found' };

/**
 * `GET /v1/preview/pages/{pageId}?token=`: the page in any status, for the admin panel's Preview. Never
 * cached. A refused or malformed token is an expired link; a page that no longer exists is not found.
 */
export async function getPagePreview(pageId: string, token: string): Promise<PagePreview> {
  if (!IdSchema.safeParse(pageId).success) {
    return { kind: 'not-found' };
  }
  if (token === '') {
    return { kind: 'expired' };
  }
  try {
    const response = await apiRequest(`/v1/preview/pages/${encodeURIComponent(pageId)}`, {
      schema: PreviewPageResponseSchema,
      query: { token },
    });
    return { kind: 'page', page: response.data };
  } catch (error) {
    if (error instanceof ApiForbiddenError || error instanceof ApiValidationError) {
      return { kind: 'expired' };
    }
    if (error instanceof ApiNotFoundError) {
      return { kind: 'not-found' };
    }
    throw error;
  }
}
