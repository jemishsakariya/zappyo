/** Turns blog post and revision rows into the admin and public contracts (P4-BE-08). */
import type { PublicUrls } from '@zappyo/storage';
import type {
  AdminBlogPost,
  AdminBlogPostSummary,
  ContentRevision,
  ContentRevisionSummary,
  PublicBlogPostListItem,
} from '@zappyo/validation';

import { readyImageUrlOf, toMediaAssetSummary } from '../../common/media/media-urls.js';
import type { BlogPostCacheFacts } from './blogs.cache-tags.js';
import type {
  BlogPostRow,
  BlogPostSummaryRow,
  PublicBlogPostCardRow,
  RevisionRow,
  RevisionSummaryRow,
} from './blogs.repository.js';

type MediaUrls = Pick<PublicUrls, 'media'>;

export function toAdminBlogPostSummary(
  row: BlogPostSummaryRow,
  publicUrls: MediaUrls,
): AdminBlogPostSummary {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt,
    status: row.status,
    isIndexable: row.isIndexable,
    featuredMediaId: row.featuredMediaId,
    featured:
      row.featuredMedia === null ? null : toMediaAssetSummary(row.featuredMedia, publicUrls),
    author: row.author === null ? null : { id: row.author.id, name: row.author.name },
    category: row.category,
    readingTimeMinutes: row.readingTimeMinutes,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    scheduledPublishAt: row.scheduledPublishAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: row.deletedAt?.toISOString() ?? null,
    updatedBy: row.updatedBy,
  };
}

export function toAdminBlogPost(row: BlogPostRow, publicUrls: MediaUrls): AdminBlogPost {
  return {
    ...toAdminBlogPostSummary(row, publicUrls),
    contentJson: row.contentJson,
    contentHtml: row.contentHtml,
    tableOfContents: row.tableOfContents,
    tags: row.tags,
    relatedPosts: row.relatedPosts,
    revisionNumber: row.revisionNumber,
  };
}

export function toBlogPostRevisionSummary(row: RevisionSummaryRow): ContentRevisionSummary {
  return {
    id: row.id,
    revisionNumber: row.revisionNumber,
    title: row.title,
    createdAt: row.createdAt.toISOString(),
    createdBy: row.createdBy,
  };
}

export function toBlogPostRevision(row: RevisionRow): ContentRevision {
  return {
    ...toBlogPostRevisionSummary(row),
    contentJson: row.contentJson,
    contentHtml: row.contentHtml,
  };
}

/** A post card for the public lists and the related posts. */
export function toPublicBlogPostListItem(
  row: PublicBlogPostCardRow,
  publicUrls: MediaUrls,
): PublicBlogPostListItem {
  return {
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt,
    featuredImageUrl: readyImageUrlOf(row.featuredMedia, publicUrls),
    featuredImageAltText: row.featuredMedia?.altText ?? '',
    author: row.author,
    category: row.category,
    readingTimeMinutes: row.readingTimeMinutes,
    publishedAt: row.publishedAt.toISOString(),
  };
}

/** What decides the website cache tags of a post change. */
export function cacheFactsOf(row: BlogPostSummaryRow): BlogPostCacheFacts {
  return {
    slug: row.slug,
    status: row.status,
    isIndexable: row.isIndexable,
    categorySlug: row.category?.slug ?? null,
  };
}

/** The fields an audit entry keeps; never the content or media URLs. */
export function auditSnapshot(row: BlogPostRow): Record<string, unknown> {
  return {
    slug: row.slug,
    title: row.title,
    status: row.status,
    isIndexable: row.isIndexable,
    featuredMediaId: row.featuredMediaId,
    authorId: row.author?.id ?? null,
    blogCategoryId: row.category?.id ?? null,
    tagIds: row.tags.map((tag) => tag.id),
    relatedPostIds: row.relatedPosts.map((post) => post.id),
  };
}
