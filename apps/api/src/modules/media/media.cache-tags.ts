/**
 * Which website cache tags a media file's text change refreshes (kyp/backend/caching.md section 6; P4-FE-14).
 * Only the alt text reaches the public: on a game page's screenshots, and on a blog post's featured image
 * (its page and the blog cards). The title is for admins only.
 */
import { cacheTags, type CacheTag } from '@zappyo/validation';

/** The public pages that show a file's alt text. */
export interface MediaPublicPlaces {
  /** Public games that show it as a screenshot. */
  gameSlugs: readonly string[];
  /** Published posts that show it as their featured image. */
  blogPostSlugs: readonly string[];
}

export function tagsForMediaAltTextChange({
  gameSlugs,
  blogPostSlugs,
}: MediaPublicPlaces): CacheTag[] {
  return [
    ...gameSlugs.map(cacheTags.game),
    ...(blogPostSlugs.length > 0 ? [cacheTags.blog()] : []),
    ...blogPostSlugs.map(cacheTags.blogPost),
  ];
}
