/**
 * What each kind of item brings to its SEO values (`SeoSubject`): its title, its own description, its path,
 * whether it may be indexed and its own sharing image. The public services and the admin preview build
 * subjects with these same functions, so the form shows exactly what the public page gets.
 *
 * Fallback descriptions use the words the website already shows on the page (kyp/frontend/seo.md section 2).
 */
import { publicPaths, type SeoSettings } from '@zappyo/validation';

import { isCategoryIndexable, isTagIndexable, plainTextOf, type SeoSubject } from './seo.rules.js';

export function gameSubject(game: {
  slug: string;
  title: string;
  shortDescription: string;
  isIndexable: boolean;
  /** The game's social image, else its featured image, else its thumbnail; or `null`. */
  imageUrl: string | null;
}): SeoSubject {
  return {
    template: 'game',
    title: game.title,
    description: game.shortDescription,
    path: publicPaths.game(game.slug),
    isIndexable: game.isIndexable,
    imageUrl: game.imageUrl,
  };
}

export function categorySubject(
  category: {
    slug: string;
    name: string;
    descriptionHtml: string;
    isVisible: boolean;
    isIndexable: boolean;
    gamesCount: number;
    bannerUrl: string | null;
  },
  settings: Pick<SeoSettings, 'categoryMinGamesToIndex'>,
): SeoSubject {
  const own = plainTextOf(category.descriptionHtml);
  return {
    template: 'category',
    title: category.name,
    description:
      own === '' ? `Play free ${category.name.toLowerCase()} games online in your browser.` : own,
    path: publicPaths.category(category.slug),
    isIndexable: isCategoryIndexable(category, settings),
    imageUrl: category.bannerUrl,
  };
}

export function tagSubject(
  tag: {
    slug: string;
    name: string;
    description: string;
    isVisible: boolean;
    isIndexable: boolean;
    gamesCount: number;
  },
  settings: Pick<SeoSettings, 'tagMinGamesToIndex'>,
): SeoSubject {
  const own = tag.description.trim();
  return {
    template: 'tag',
    title: tag.name,
    description: own === '' ? `Free ${tag.name.toLowerCase()} games to play in your browser.` : own,
    path: publicPaths.tag(tag.slug),
    isIndexable: isTagIndexable(tag, settings),
    imageUrl: null,
  };
}

export function collectionSubject(collection: {
  slug: string;
  title: string;
  descriptionHtml: string;
  isIndexable: boolean;
  coverUrl: string | null;
}): SeoSubject {
  return {
    template: 'collection',
    title: collection.title,
    description: plainTextOf(collection.descriptionHtml),
    path: publicPaths.collection(collection.slug),
    isIndexable: collection.isIndexable,
    imageUrl: collection.coverUrl,
  };
}

export function pageSubject(page: {
  slug: string;
  title: string;
  contentHtml: string;
  isIndexable: boolean;
}): SeoSubject {
  return {
    template: 'page',
    title: page.title,
    description: plainTextOf(page.contentHtml),
    path: publicPaths.cmsPage(page.slug),
    isIndexable: page.isIndexable,
    imageUrl: null,
  };
}

export function blogPostSubject(post: {
  slug: string;
  title: string;
  excerpt: string;
  contentHtml: string;
  isIndexable: boolean;
  featuredUrl: string | null;
}): SeoSubject {
  const excerpt = post.excerpt.trim();
  return {
    template: 'blogPost',
    title: post.title,
    description: excerpt === '' ? plainTextOf(post.contentHtml) : excerpt,
    path: publicPaths.blogPost(post.slug),
    isIndexable: post.isIndexable,
    imageUrl: post.featuredUrl,
  };
}
