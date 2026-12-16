/**
 * The public blog (P4-BE-08): published posts, one post with its author, table of contents and related posts,
 * and the blog categories. Drafts, scheduled, unpublished and deleted posts never appear.
 */
import type { DatabaseClient } from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';
import type {
  ListPublicBlogPostsQuery,
  PublicBlogCategory,
  PublicBlogPost,
  PublicBlogPostListItem,
} from '@zappyo/validation';

import { NotFoundError } from '../../common/errors/index.js';
import { paginate, type Page } from '../../common/http/paginate.js';
import { readyImageUrlOf } from '../../common/media/media-urls.js';
import { blogPostSubject, type SeoResolver } from '../seo/index.js';
import { toPublicBlogPostListItem } from './blogs.mapper.js';
import type {
  BlogPostRow,
  BlogPostsRepository,
  PublicBlogCategoryRow,
} from './blogs.repository.js';

/** The most related posts a post page shows. */
export const RELATED_POSTS_SHOWN = 3;

type Repository = Pick<
  BlogPostsRepository,
  | 'listPublished'
  | 'findPublishedBySlug'
  | 'publishedCards'
  | 'newestInCategory'
  | 'findAuthorProfile'
  | 'listPublicCategories'
  | 'findPublicCategory'
>;

export interface PublicPostBuilderDependencies {
  repository: Pick<Repository, 'publishedCards' | 'newestInCategory' | 'findAuthorProfile'>;
  seo: Pick<SeoResolver, 'forItem'>;
  publicUrls: Pick<PublicUrls, 'media'>;
}

/** The post page fields, shared by the public post and the draft preview (`publishedAt` set by the caller). */
export type PublicPostFields = Omit<PublicBlogPost, 'publishedAt'>;

/**
 * Builds a post page: the published posts of the manual related list, else the newest of the same category,
 * at most three; the author's bio and avatar; the `seo` block.
 */
export function createPublicPostBuilder({
  repository,
  seo,
  publicUrls,
}: PublicPostBuilderDependencies): (row: BlogPostRow) => Promise<PublicPostFields> {
  async function relatedOf(row: BlogPostRow): Promise<PublicBlogPostListItem[]> {
    const manual = await repository.publishedCards(row.relatedPosts.map((post) => post.id));
    const cards =
      manual.length > 0 || row.category === null
        ? manual
        : await repository.newestInCategory(row.category.id, row.id, RELATED_POSTS_SHOWN);
    return cards
      .slice(0, RELATED_POSTS_SHOWN)
      .map((card) => toPublicBlogPostListItem(card, publicUrls));
  }

  async function authorOf(row: BlogPostRow): Promise<PublicBlogPost['author']> {
    if (row.author === null) {
      return null;
    }
    const profile = await repository.findAuthorProfile(row.author.id);
    return {
      slug: row.author.slug,
      name: row.author.name,
      bio: profile?.bio ?? '',
      avatarUrl: readyImageUrlOf(profile?.avatar ?? null, publicUrls),
    };
  }

  return async (row) => {
    const featuredImageUrl = readyImageUrlOf(row.featuredMedia, publicUrls);
    const [author, relatedPosts, seoBlock] = await Promise.all([
      authorOf(row),
      relatedOf(row),
      seo.forItem(
        { entityType: 'BLOG_POST', entityId: row.id },
        blogPostSubject({
          slug: row.slug,
          title: row.title,
          excerpt: row.excerpt,
          contentHtml: row.contentHtml,
          isIndexable: row.isIndexable,
          featuredUrl: featuredImageUrl,
        }),
      ),
    ]);
    return {
      slug: row.slug,
      title: row.title,
      excerpt: row.excerpt,
      featuredImageUrl,
      featuredImageAltText: row.featuredMedia?.altText ?? '',
      author,
      category: row.category === null ? null : { slug: row.category.slug, name: row.category.name },
      readingTimeMinutes: row.readingTimeMinutes,
      contentHtml: row.contentHtml,
      tableOfContents: row.tableOfContents,
      tags: row.tags.map((tag) => ({ slug: tag.slug, name: tag.name })),
      relatedPosts,
      isIndexable: row.isIndexable,
      updatedAt: row.updatedAt.toISOString(),
      seo: seoBlock,
    };
  };
}

export interface PublicBlogServiceDependencies {
  database: DatabaseClient;
  repository: Repository;
  seo: Pick<SeoResolver, 'forItem'>;
  publicUrls: Pick<PublicUrls, 'media'>;
}

export interface PublicBlogService {
  listPosts(query: ListPublicBlogPostsQuery): Promise<Page<PublicBlogPostListItem>>;
  getPost(slug: string): Promise<PublicBlogPost>;
  listCategories(): Promise<PublicBlogCategory[]>;
  getCategory(slug: string): Promise<PublicBlogCategory>;
}

function toPublicCategory(row: PublicBlogCategoryRow): PublicBlogCategory {
  return {
    slug: row.slug,
    name: row.name,
    description: row.description,
    postsCount: row.postsCount,
  };
}

export function createPublicBlogService({
  database,
  repository,
  seo,
  publicUrls,
}: PublicBlogServiceDependencies): PublicBlogService {
  const buildPost = createPublicPostBuilder({ repository, seo, publicUrls });

  return {
    async listPosts(query) {
      return paginate(query, async (window) => {
        const { items, total } = await repository.listPublished(
          { categorySlug: query.category, tagSlug: query.tag },
          window,
        );
        return { items: items.map((row) => toPublicBlogPostListItem(row, publicUrls)), total };
      });
    },

    async getPost(slug) {
      const row = await repository.findPublishedBySlug(database, slug);
      // `findPublishedBySlug` only answers posts with a publication time.
      if (row === null || row.publishedAt === null) {
        throw new NotFoundError('NOT_FOUND', 'This post does not exist.');
      }
      return { ...(await buildPost(row)), publishedAt: row.publishedAt.toISOString() };
    },

    async listCategories() {
      return (await repository.listPublicCategories()).map(toPublicCategory);
    },

    async getCategory(slug) {
      const row = await repository.findPublicCategory(slug);
      if (row === null) {
        throw new NotFoundError('NOT_FOUND', 'This blog category does not exist.');
      }
      return toPublicCategory(row);
    },
  };
}
