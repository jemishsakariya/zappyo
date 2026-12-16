import {
  dataOf,
  isReservedBlogPostSlug,
  listOf,
  PreviewBlogPostSchema,
  PublicBlogCategorySchema,
  PublicBlogPostListItemSchema,
  PublicBlogPostSchema,
  type PreviewBlogPost,
  type PublicBlogCategory,
  type PublicBlogPost,
} from '@zappyo/validation';
import { z } from 'zod';

import { CACHE_LIFETIME_SECONDS, cacheTags, type CacheTag } from '@/lib/cache-tags';

import { cachedRead, readItemBySlug } from './catalog-request';
import { readContentPreview, type ContentPreview } from './content-preview';

/** Posts on one page of the blog and of a blog category. */
export const BLOG_PAGE_SIZE = 12;

const PostListSchema = listOf(PublicBlogPostListItemSchema);
export type BlogPostPage = z.infer<typeof PostListSchema>;

/**
 * `GET /v1/blog/posts`: published posts, newest first, one page. Cached under `blog` (any post change), and
 * a category's list under `blog-category:{slug}` too.
 */
export function listBlogPosts(filter: { category?: string; page: number }): Promise<BlogPostPage> {
  const tags: CacheTag[] = [cacheTags.blog()];
  if (filter.category !== undefined) {
    tags.push(cacheTags.blogCategory(filter.category));
  }
  return cachedRead('/v1/blog/posts', PostListSchema, tags, CACHE_LIFETIME_SECONDS.list, {
    category: filter.category,
    page: filter.page,
    pageSize: BLOG_PAGE_SIZE,
  });
}

/** `GET /v1/blog/categories`: the categories with at least one published post. */
export async function listBlogCategories(): Promise<PublicBlogCategory[]> {
  const response = await cachedRead(
    '/v1/blog/categories',
    dataOf(z.array(PublicBlogCategorySchema)),
    [cacheTags.blog()],
    CACHE_LIFETIME_SECONDS.list,
  );
  return response.data;
}

/**
 * `GET /v1/blog/posts/{slug}`: one published post, or `null` (not a slug, a reserved word such as
 * `category`, a draft, scheduled or unknown). Cached under `blog-post:{slug}`, `blog` and `seo`.
 */
export function getBlogPost(slug: string): Promise<PublicBlogPost | null> {
  if (isReservedBlogPostSlug(slug)) {
    return Promise.resolve(null);
  }
  return readItemBySlug(slug, async (checked) => {
    const response = await cachedRead(
      `/v1/blog/posts/${encodeURIComponent(checked)}`,
      dataOf(PublicBlogPostSchema),
      [cacheTags.blogPost(checked), cacheTags.blog(), cacheTags.seo()],
      CACHE_LIFETIME_SECONDS.item,
    );
    return response.data;
  });
}

/** `GET /v1/blog/categories/{slug}`: one blog category (its post count may be 0), or `null`. */
export function getBlogCategory(slug: string): Promise<PublicBlogCategory | null> {
  return readItemBySlug(slug, async (checked) => {
    const response = await cachedRead(
      `/v1/blog/categories/${encodeURIComponent(checked)}`,
      dataOf(PublicBlogCategorySchema),
      [cacheTags.blogCategory(checked), cacheTags.blog()],
      CACHE_LIFETIME_SECONDS.item,
    );
    return response.data;
  });
}

/** `GET /v1/preview/blog/posts/{postId}?token=`: the post in any status, for the admin's Preview. */
export function getBlogPostPreview(
  postId: string,
  token: string,
): Promise<ContentPreview<PreviewBlogPost>> {
  return readContentPreview(
    (id) => `/v1/preview/blog/posts/${id}`,
    dataOf(PreviewBlogPostSchema),
    postId,
    token,
  );
}
