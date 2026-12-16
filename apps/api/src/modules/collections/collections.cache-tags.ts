/** Which website cache tags a collection change refreshes (kyp/backend/caching.md section 6). */
import { cacheTags, type CacheTag } from '@zappyo/validation';

/** What decides the tags of one collection. */
export interface CollectionCacheFacts {
  slug: string;
  /** `PUBLISHED` collections are public. */
  status: string;
}

/**
 * A collection the public could see before or after the change refreshes the collection list, its own page
 * (the old and the new slug), the homepage (a homepage section may show it) and the menus (a menu item may
 * point at it, P4-BE-11). A draft refreshes nothing.
 * A published collection's new slug also refreshes `seo`: the redirect from its old address and the
 * sitemap. `before` or `after` is `null` when the collection did not exist then.
 */
export function tagsForCollectionChange(
  before: CollectionCacheFacts | null,
  after: CollectionCacheFacts | null,
): CacheTag[] {
  const seen = [before, after].filter(
    (facts): facts is CollectionCacheFacts => facts?.status === 'PUBLISHED',
  );
  if (seen.length === 0) {
    return [];
  }
  return [
    ...new Set([
      cacheTags.collections(),
      ...seen.map((facts) => cacheTags.collection(facts.slug)),
      cacheTags.home(),
      cacheTags.navigation(),
      ...(before?.status === 'PUBLISHED' && after !== null && after.slug !== before.slug
        ? [cacheTags.seo()]
        : []),
    ]),
  ];
}
