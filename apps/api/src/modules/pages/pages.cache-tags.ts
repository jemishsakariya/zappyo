/** Which website cache tags a CMS page change refreshes (kyp/backend/caching.md section 6). */
import { cacheTags, DEVELOPER_TERMS_PAGE_SLUG, type CacheTag } from '@zappyo/validation';

/** What decides the tags of one page. */
export interface PageCacheFacts {
  slug: string;
  /** `PUBLISHED` pages are public. */
  status: string;
  isIndexable: boolean;
}

/**
 * A page the public could see before or after the change refreshes the page list, its own page (the old and
 * the new slug) and the menus (a header, footer or menu link may point at it). A page the public never saw
 * refreshes nothing. A published page's new slug, a page appearing or leaving and a public page's index switch
 * also refresh `seo`: the redirect from its old address and the sitemap. The `developer-terms` page appearing
 * or leaving also refreshes `settings`: it opens or closes submissions (`submissionsOpen`, decision 0028).
 * `before` or `after` is `null` when the page did not exist then.
 */
export function tagsForPageChange(
  before: PageCacheFacts | null,
  after: PageCacheFacts | null,
): CacheTag[] {
  const wasPublic = before?.status === 'PUBLISHED';
  const isPublic = after?.status === 'PUBLISHED';
  const seen = [before, after].filter(
    (facts): facts is PageCacheFacts => facts?.status === 'PUBLISHED',
  );
  if (seen.length === 0) {
    return [];
  }
  const sitemapChanged =
    wasPublic !== isPublic ||
    (wasPublic && (after?.slug !== before.slug || after.isIndexable !== before.isIndexable));
  const termsChanged = isPublicTerms(before) !== isPublicTerms(after);
  return [
    ...new Set([
      cacheTags.pages(),
      ...seen.map((facts) => cacheTags.page(facts.slug)),
      cacheTags.navigation(),
      ...(sitemapChanged ? [cacheTags.seo()] : []),
      ...(termsChanged ? [cacheTags.settings()] : []),
    ]),
  ];
}

function isPublicTerms(facts: PageCacheFacts | null): boolean {
  return facts?.status === 'PUBLISHED' && facts.slug === DEVELOPER_TERMS_PAGE_SLUG;
}
