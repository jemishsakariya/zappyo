/**
 * Which website cache tags a blog change refreshes (kyp/backend/caching.md section 6; P4-BE-08). The website
 * tags each post page with `blog` too, because it shows related posts and category names, so `blog` reaches
 * every blog page.
 */
import { cacheTags, type CacheTag } from '@zappyo/validation';

/** What decides the tags of one post. */
export interface BlogPostCacheFacts {
  slug: string;
  /** `PUBLISHED` posts are public. */
  status: string;
  isIndexable: boolean;
  /** The slug of its category, if any. */
  categorySlug: string | null;
}

/**
 * A post the public could see before or after the change refreshes the blog lists, its own page (old and new
 * slug) and its category pages (old and new). A post the public never saw refreshes nothing. A post appearing
 * or leaving, or a public post's new slug or index switch, also refreshes `seo` (the redirect and the
 * sitemap, which lists the categories with a published post).
 */
export function tagsForBlogPostChange(
  before: BlogPostCacheFacts | null,
  after: BlogPostCacheFacts | null,
): CacheTag[] {
  const wasPublic = before?.status === 'PUBLISHED';
  const isPublic = after?.status === 'PUBLISHED';
  const seen = [before, after].filter(
    (facts): facts is BlogPostCacheFacts => facts?.status === 'PUBLISHED',
  );
  if (seen.length === 0) {
    return [];
  }
  const sitemapChanged =
    wasPublic !== isPublic ||
    (wasPublic &&
      (after?.slug !== before.slug ||
        after.isIndexable !== before.isIndexable ||
        after.categorySlug !== before.categorySlug));
  return [
    ...new Set([
      cacheTags.blog(),
      ...seen.map((facts) => cacheTags.blogPost(facts.slug)),
      ...seen.flatMap((facts) =>
        facts.categorySlug === null ? [] : [cacheTags.blogCategory(facts.categorySlug)],
      ),
      ...(sitemapChanged ? [cacheTags.seo()] : []),
    ]),
  ];
}

/**
 * A blog category is always public: every change refreshes the blog and its page (old and new slug); a new
 * slug or a deletion also refreshes `seo` (the redirect and the sitemap).
 */
export function tagsForBlogCategoryChange(
  before: { slug: string } | null,
  after: { slug: string } | null,
): CacheTag[] {
  const slugs = [before?.slug, after?.slug].filter((slug): slug is string => slug !== undefined);
  const addressChanged = before !== null && before.slug !== after?.slug;
  return [
    ...new Set([
      cacheTags.blog(),
      ...slugs.map((slug) => cacheTags.blogCategory(slug)),
      ...(addressChanged ? [cacheTags.seo()] : []),
    ]),
  ];
}

/** Tags and authors show on cards and post pages only: `blog` covers them. */
export function tagsForBlogLabelChange(): CacheTag[] {
  return [cacheTags.blog()];
}
