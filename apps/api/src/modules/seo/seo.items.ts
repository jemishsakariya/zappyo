/**
 * The items an SEO override can belong to, as the admin SEO form sees them (decision 0025 point 2): how to
 * find one, which permission edits it besides `seo.manage`, its subject for the preview, and how to save
 * its own index switch. A deleted item (or a game in the trash) is not found.
 */
import type { DatabaseClient, Transaction } from '@zappyo/database';
import type { PublicUrls } from '@zappyo/storage';
import {
  STATIC_SEO_ROUTE_KEYS,
  type PermissionKey,
  type SeoMetadataTarget,
  type SeoSettings,
} from '@zappyo/validation';
import { z } from 'zod';

import { readyImageUrlOf } from '../../common/media/media-urls.js';
import type { SeoOwner } from './seo.repository.js';
import { staticRouteSubject } from './seo.resolver.js';
import type { SeoSubject } from './seo.rules.js';
import {
  blogPostSubject,
  categorySubject,
  collectionSubject,
  gameSubject,
  pageSubject,
  tagSubject,
} from './seo.subjects.js';

type Database = DatabaseClient | Transaction;
type Urls = Pick<PublicUrls, 'media'>;

/** Besides `seo.manage`, who may read and save an item's SEO fields. Fixed pages: `seo.manage` only. */
export const SEO_EDIT_PERMISSIONS: Readonly<Record<SeoMetadataTarget, PermissionKey | null>> = {
  game: 'games.edit',
  category: 'categories.manage',
  tag: 'tags.manage',
  collection: 'collections.manage',
  page: 'pages.manage',
  'blog-post': 'blog.manage',
  'static-route': null,
};

const MEDIA_SELECT = {
  id: true,
  kind: true,
  status: true,
  width: true,
  height: true,
  altText: true,
  variants: true,
} as const;

const ItemIdSchema = z.uuid();

/** The image roles a game shares on social sites, best first. */
const GAME_SHARE_ROLES = ['SOCIAL', 'FEATURED', 'THUMBNAIL'] as const;

async function findGame(client: Database, id: string) {
  return client.game.findFirst({
    where: { id, deletedAt: null },
    select: {
      slug: true,
      title: true,
      shortDescription: true,
      isIndexable: true,
      media: {
        where: { role: { in: [...GAME_SHARE_ROLES] } },
        select: { role: true, mediaAsset: { select: MEDIA_SELECT } },
      },
    },
  });
}

type GameShareMedia = NonNullable<Awaited<ReturnType<typeof findGame>>>['media'][number];
export type SeoItemMedia = GameShareMedia['mediaAsset'];

/** One item, as the SEO form needs it. */
export interface SeoItem {
  owner: SeoOwner;
  /** The item's title or name. */
  label: string;
  /** Its slug, for cache tags; `null` for fixed pages. */
  slug: string | null;
  /** Its own index switch; `null` for fixed pages. */
  isIndexable: boolean | null;
  /** Whether the public can see it now (collections, pages and posts are public once published). */
  isPublished: boolean;
  /** A game's `SOCIAL` image, else `null`. */
  socialImage: SeoItemMedia | null;
  subject: SeoSubject;
}

function shareImageUrl(media: readonly GameShareMedia[], urls: Urls): string | null {
  for (const role of GAME_SHARE_ROLES) {
    const url = readyImageUrlOf(media.find((item) => item.role === role)?.mediaAsset ?? null, urls);
    if (url !== null) {
      return url;
    }
  }
  return null;
}

/** The override owner for a target and the `{entityId}` of the route, or `null` when it cannot exist. */
export function seoOwnerOf(target: SeoMetadataTarget, entityId: string): SeoOwner | null {
  if (target === 'static-route') {
    return STATIC_SEO_ROUTE_KEYS.some((key) => key === entityId)
      ? { entityType: 'STATIC_ROUTE', routeKey: entityId }
      : null;
  }
  if (!ItemIdSchema.safeParse(entityId).success) {
    return null;
  }
  const entityTypes = {
    game: 'GAME',
    category: 'CATEGORY',
    tag: 'TAG',
    collection: 'COLLECTION',
    page: 'CONTENT_PAGE',
    'blog-post': 'BLOG_POST',
  } as const;
  return { entityType: entityTypes[target], entityId };
}

/** The item behind an owner, or `null` when it does not exist (or is deleted). */
export async function loadSeoItem(
  client: Database,
  owner: SeoOwner,
  settings: SeoSettings,
  urls: Urls,
): Promise<SeoItem | null> {
  const base = { owner, socialImage: null };
  switch (owner.entityType) {
    case 'STATIC_ROUTE': {
      const subject = staticRouteSubject(
        STATIC_SEO_ROUTE_KEYS.find((key) => key === owner.routeKey) ?? 'home',
      );
      return {
        ...base,
        label: subject.title,
        slug: null,
        isIndexable: null,
        isPublished: true,
        subject,
      };
    }
    case 'GAME': {
      const game = await findGame(client, owner.entityId);
      if (game === null) {
        return null;
      }
      return {
        ...base,
        label: game.title,
        slug: game.slug,
        isIndexable: game.isIndexable,
        isPublished: true,
        socialImage: game.media.find((item) => item.role === 'SOCIAL')?.mediaAsset ?? null,
        subject: gameSubject({ ...game, imageUrl: shareImageUrl(game.media, urls) }),
      };
    }
    case 'CATEGORY': {
      const category = await client.category.findFirst({
        where: { id: owner.entityId, deletedAt: null },
        select: {
          slug: true,
          name: true,
          descriptionHtml: true,
          isVisible: true,
          isIndexable: true,
          gamesCount: true,
          bannerMedia: { select: MEDIA_SELECT },
        },
      });
      if (category === null) {
        return null;
      }
      return {
        ...base,
        label: category.name,
        slug: category.slug,
        isIndexable: category.isIndexable,
        isPublished: category.isVisible,
        subject: categorySubject(
          {
            ...category,
            gamesCount: Number(category.gamesCount),
            bannerUrl: readyImageUrlOf(category.bannerMedia, urls),
          },
          settings,
        ),
      };
    }
    case 'TAG': {
      const tag = await client.tag.findFirst({
        where: { id: owner.entityId, deletedAt: null },
        select: {
          slug: true,
          name: true,
          description: true,
          isVisible: true,
          isIndexable: true,
          gamesCount: true,
        },
      });
      if (tag === null) {
        return null;
      }
      return {
        ...base,
        label: tag.name,
        slug: tag.slug,
        isIndexable: tag.isIndexable,
        isPublished: tag.isVisible,
        subject: tagSubject({ ...tag, gamesCount: Number(tag.gamesCount) }, settings),
      };
    }
    case 'COLLECTION': {
      const collection = await client.collection.findFirst({
        where: { id: owner.entityId, deletedAt: null },
        select: {
          slug: true,
          title: true,
          descriptionHtml: true,
          isIndexable: true,
          status: true,
          coverMedia: { select: MEDIA_SELECT },
        },
      });
      if (collection === null) {
        return null;
      }
      return {
        ...base,
        label: collection.title,
        slug: collection.slug,
        isIndexable: collection.isIndexable,
        isPublished: collection.status === 'PUBLISHED',
        subject: collectionSubject({
          ...collection,
          coverUrl: readyImageUrlOf(collection.coverMedia, urls),
        }),
      };
    }
    case 'CONTENT_PAGE': {
      const page = await client.contentPage.findFirst({
        where: { id: owner.entityId, deletedAt: null },
        select: { slug: true, title: true, contentHtml: true, isIndexable: true, status: true },
      });
      if (page === null) {
        return null;
      }
      return {
        ...base,
        label: page.title,
        slug: page.slug,
        isIndexable: page.isIndexable,
        isPublished: page.status === 'PUBLISHED',
        subject: pageSubject(page),
      };
    }
    case 'BLOG_POST': {
      const post = await client.blogPost.findFirst({
        where: { id: owner.entityId, deletedAt: null },
        select: {
          slug: true,
          title: true,
          excerpt: true,
          contentHtml: true,
          isIndexable: true,
          status: true,
          featuredMedia: { select: MEDIA_SELECT },
        },
      });
      if (post === null) {
        return null;
      }
      return {
        ...base,
        label: post.title,
        slug: post.slug,
        isIndexable: post.isIndexable,
        isPublished: post.status === 'PUBLISHED',
        subject: blogPostSubject({
          ...post,
          featuredUrl: readyImageUrlOf(post.featuredMedia, urls),
        }),
      };
    }
  }
}

/**
 * Saves an item's own index switch. Fixed pages have none. The item's `updatedAt` is kept as it was: the
 * switch belongs to the SEO fields (decision 0025 point 2), whose own `updatedAt` guards it, so the item's
 * own form, open beside the SEO card, is not made stale by it (P4-AD-02).
 */
export async function saveItemIndexable(
  client: Transaction,
  owner: Exclude<SeoOwner, { entityType: 'STATIC_ROUTE' }>,
  isIndexable: boolean,
): Promise<void> {
  const where = { id: owner.entityId };
  const select = { updatedAt: true };
  switch (owner.entityType) {
    case 'GAME': {
      const { updatedAt } = await client.game.findUniqueOrThrow({ where, select });
      await client.game.update({ where, data: { isIndexable, updatedAt } });
      return;
    }
    case 'CATEGORY': {
      const { updatedAt } = await client.category.findUniqueOrThrow({ where, select });
      await client.category.update({ where, data: { isIndexable, updatedAt } });
      return;
    }
    case 'TAG': {
      const { updatedAt } = await client.tag.findUniqueOrThrow({ where, select });
      await client.tag.update({ where, data: { isIndexable, updatedAt } });
      return;
    }
    case 'COLLECTION': {
      const { updatedAt } = await client.collection.findUniqueOrThrow({ where, select });
      await client.collection.update({ where, data: { isIndexable, updatedAt } });
      return;
    }
    case 'CONTENT_PAGE': {
      const { updatedAt } = await client.contentPage.findUniqueOrThrow({ where, select });
      await client.contentPage.update({ where, data: { isIndexable, updatedAt } });
      return;
    }
    case 'BLOG_POST': {
      const { updatedAt } = await client.blogPost.findUniqueOrThrow({ where, select });
      await client.blogPost.update({ where, data: { isIndexable, updatedAt } });
      return;
    }
  }
}

/** Replaces a game's `SOCIAL` image (`null` removes it). */
export async function saveGameSocialImage(
  client: Transaction,
  gameId: string,
  mediaAssetId: string | null,
): Promise<void> {
  await client.gameMedia.deleteMany({ where: { gameId, role: 'SOCIAL' } });
  if (mediaAssetId !== null) {
    await client.gameMedia.create({ data: { gameId, mediaAssetId, role: 'SOCIAL' } });
  }
}
