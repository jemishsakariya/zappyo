import type {
  AdminBlogAuthor,
  AdminBlogCategory,
  AdminBlogPostSummary,
  AdminBlogTag,
  ListBlogPostsQuery,
  ListBlogTaxonomyQuery,
} from '@zappyo/validation';

import type { ListResult } from '@/services/api-client';

/** Sample blog posts, categories, tags and authors for the blog tests. */

export const NEWS_CATEGORY_ID = '01900000-0000-7000-8000-0000000001c1';
export const GUIDES_CATEGORY_ID = '01900000-0000-7000-8000-0000000001c2';
export const MAYA_AUTHOR_ID = '01900000-0000-7000-8000-0000000001a1';
export const OMAR_AUTHOR_ID = '01900000-0000-7000-8000-0000000001a2';
export const TIPS_TAG_ID = '01900000-0000-7000-8000-0000000001b1';

const EDITOR = { id: '01900000-0000-7000-8000-0000000000ad', displayName: 'Rita Editor' };

/** "Ten winter games": published in News by Maya Writer. */
export function sampleBlogPostSummary(
  overrides: Partial<AdminBlogPostSummary> = {},
): AdminBlogPostSummary {
  const id = overrides.id ?? '01900000-0000-7000-8000-000000000101';
  return {
    id,
    slug: 'ten-winter-games',
    title: 'Ten winter games',
    excerpt: 'Snowy games to play this month.',
    status: 'PUBLISHED',
    isIndexable: true,
    featuredMediaId: null,
    featured: null,
    author: { id: MAYA_AUTHOR_ID, name: 'Maya Writer' },
    category: { id: NEWS_CATEGORY_ID, slug: 'news', name: 'News' },
    readingTimeMinutes: 4,
    publishedAt: '2026-12-03T10:00:00.000Z',
    scheduledPublishAt: null,
    createdAt: '2026-12-01T09:00:00.000Z',
    updatedAt: '2026-12-04T10:00:00.000Z',
    updatedBy: EDITOR,
    ...overrides,
  };
}

export function sampleBlogCategory(overrides: Partial<AdminBlogCategory> = {}): AdminBlogCategory {
  return {
    id: NEWS_CATEGORY_ID,
    slug: 'news',
    name: 'News',
    description: '',
    sortOrder: 0,
    postsCount: 2,
    createdAt: '2026-11-01T09:00:00.000Z',
    updatedAt: '2026-11-01T09:00:00.000Z',
    ...overrides,
  };
}

export function sampleBlogTag(overrides: Partial<AdminBlogTag> = {}): AdminBlogTag {
  return {
    id: TIPS_TAG_ID,
    slug: 'tips',
    name: 'Tips',
    postsCount: 1,
    createdAt: '2026-11-01T09:00:00.000Z',
    updatedAt: '2026-11-01T09:00:00.000Z',
    ...overrides,
  };
}

export function sampleBlogAuthor(overrides: Partial<AdminBlogAuthor> = {}): AdminBlogAuthor {
  return {
    id: MAYA_AUTHOR_ID,
    slug: 'maya-writer',
    name: 'Maya Writer',
    bio: '',
    avatarMediaId: null,
    avatar: null,
    adminUserId: null,
    postsCount: 2,
    createdAt: '2026-11-01T09:00:00.000Z',
    updatedAt: '2026-11-01T09:00:00.000Z',
    ...overrides,
  };
}

/** One page of a list, as the API returns it. */
export function onePage<T>(items: readonly T[], page = 1, pageSize = 100): ListResult<T> {
  const start = (page - 1) * pageSize;
  return {
    data: items.slice(start, start + pageSize),
    meta: { page, pageSize, total: items.length, totalPages: Math.ceil(items.length / pageSize) },
  };
}

/** Answers a taxonomy list request as the API would: the items whose name matches `q`, one page. */
export function taxonomyPage<T extends { name: string }>(
  items: readonly T[],
  params: ListBlogTaxonomyQuery,
): ListResult<T> {
  const q = params.q?.toLowerCase();
  const matching = items.filter((item) => q === undefined || item.name.toLowerCase().includes(q));
  return onePage(matching, params.page, params.pageSize);
}

/** Answers a posts list request as the API would: matching `q`, status, category and author. */
export function blogPostsPage(
  posts: readonly AdminBlogPostSummary[],
  params: ListBlogPostsQuery,
): ListResult<AdminBlogPostSummary> {
  const q = params.q?.toLowerCase();
  const matching = posts.filter(
    (post) =>
      (q === undefined || post.title.toLowerCase().includes(q) || post.slug.includes(q)) &&
      (params.status === undefined || post.status === params.status) &&
      (params.blogCategoryId === undefined || post.category?.id === params.blogCategoryId) &&
      (params.authorId === undefined || post.author?.id === params.authorId),
  );
  return onePage(matching, params.page, params.pageSize);
}
