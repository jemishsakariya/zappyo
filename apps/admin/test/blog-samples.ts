import type {
  AdminBlogAuthor,
  AdminBlogPost,
  AdminBlogCategory,
  AdminBlogPostSummary,
  AdminBlogTag,
  ListBlogPostsQuery,
  ListBlogTaxonomyQuery,
  MediaAssetSummary,
} from '@zappyo/validation';

import type { ListResult } from '@/services/api-client';

/** Sample blog posts, categories, tags and authors for the blog tests. */

export const NEWS_CATEGORY_ID = '01900000-0000-7000-8000-0000000001c1';
export const GUIDES_CATEGORY_ID = '01900000-0000-7000-8000-0000000001c2';
export const MAYA_AUTHOR_ID = '01900000-0000-7000-8000-0000000001a1';
export const OMAR_AUTHOR_ID = '01900000-0000-7000-8000-0000000001a2';
export const TIPS_TAG_ID = '01900000-0000-7000-8000-0000000001b1';

export const WINTER_POST_ID = '01900000-0000-7000-8000-000000000101';

/** The featured image of the sample post. */
export const WINTER_IMAGE: MediaAssetSummary = {
  id: '01900000-0000-7000-8000-0000000001e1',
  kind: 'IMAGE',
  status: 'READY',
  url: 'https://assets.example.test/media/2026/12/snow.webp',
  width: 1200,
  height: 630,
  altText: 'A snowy hill',
};

const EDITOR = { id: '01900000-0000-7000-8000-0000000000ad', displayName: 'Rita Editor' };

/** "Ten winter games": published in News by Maya Writer. */
export function sampleBlogPostSummary(
  overrides: Partial<AdminBlogPostSummary> = {},
): AdminBlogPostSummary {
  const id = overrides.id ?? WINTER_POST_ID;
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
    deletedAt: null,
    updatedBy: EDITOR,
    ...overrides,
  };
}

/** "Ten winter games" with its content, as the editor loads it: two sections, tagged Tips. */
export function sampleBlogPost(overrides: Partial<AdminBlogPost> = {}): AdminBlogPost {
  return {
    ...sampleBlogPostSummary(),
    featuredMediaId: WINTER_IMAGE.id,
    featured: WINTER_IMAGE,
    contentJson: null,
    contentHtml:
      '<h2 id="sledging">Sledging</h2><p>Fast.</p><h3 id="hills">Hills</h3><p>Steep.</p>',
    tableOfContents: [
      { level: 2, text: 'Sledging', anchor: 'sledging' },
      { level: 3, text: 'Hills', anchor: 'hills' },
    ],
    tags: [{ id: TIPS_TAG_ID, slug: 'tips', name: 'Tips' }],
    relatedPosts: [],
    revisionNumber: 2,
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
