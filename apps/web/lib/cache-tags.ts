import { SLUG_PATTERN } from '@zappyo/validation';

/*
 * Every cache tag of the website (kyp/frontend/routing-and-rendering.md section 2). Nobody writes a tag
 * string by hand: services and the revalidation endpoint use these functions.
 */

/** Tags that name one list or one area. */
const FIXED_TAGS = [
  'settings',
  'navigation',
  'home',
  'games',
  'categories',
  'tags',
  'collections',
  'pages',
  'blog',
  'faqs',
  'ads',
  'seo',
] as const;

/** Tags that name one item, written `{prefix}:{slug}`. */
const ITEM_TAG_PREFIXES = ['game', 'category', 'tag', 'collection', 'page', 'blog-post'] as const;

type FixedTag = (typeof FIXED_TAGS)[number];
type ItemTagPrefix = (typeof ITEM_TAG_PREFIXES)[number];

/** A cache tag the website knows. */
export type CacheTag = FixedTag | `${ItemTagPrefix}:${string}`;

export const cacheTags = {
  /** Site name, logo, default theme, feature switches. */
  settings: (): CacheTag => 'settings',
  /** Header, sidebar and footer menus. */
  navigation: (): CacheTag => 'navigation',
  /** Homepage sections and their game lists. */
  home: (): CacheTag => 'home',
  /** Every list of games. */
  games: (): CacheTag => 'games',
  /** One game page. */
  game: (slug: string): CacheTag => `game:${slug}`,
  /** The list of categories. */
  categories: (): CacheTag => 'categories',
  /** One category page. */
  category: (slug: string): CacheTag => `category:${slug}`,
  /** The list of tags. */
  tags: (): CacheTag => 'tags',
  /** One tag page. */
  tag: (slug: string): CacheTag => `tag:${slug}`,
  /** The list of collections. */
  collections: (): CacheTag => 'collections',
  /** One collection page. */
  collection: (slug: string): CacheTag => `collection:${slug}`,
  /** The list of CMS pages. */
  pages: (): CacheTag => 'pages',
  /** One CMS page. */
  page: (slug: string): CacheTag => `page:${slug}`,
  /** Blog lists. */
  blog: (): CacheTag => 'blog',
  /** One blog post. */
  blogPost: (slug: string): CacheTag => `blog-post:${slug}`,
  /** The global FAQ. */
  faqs: (): CacheTag => 'faqs',
  /** Ad providers and placements. */
  ads: (): CacheTag => 'ads',
  /** SEO defaults, robots rules, redirects, verification codes. */
  seo: (): CacheTag => 'seo',
} as const;

function isFixedTag(tag: string): tag is FixedTag {
  return FIXED_TAGS.some((fixed) => fixed === tag);
}

function isItemTagPrefix(prefix: string): prefix is ItemTagPrefix {
  return ITEM_TAG_PREFIXES.some((known) => known === prefix);
}

/** Whether a string from outside (the revalidation endpoint's body) is a tag the website knows. */
export function isKnownCacheTag(tag: string): tag is CacheTag {
  if (isFixedTag(tag)) {
    return true;
  }
  const separator = tag.indexOf(':');
  if (separator === -1) {
    return false;
  }
  const prefix = tag.slice(0, separator);
  const slug = tag.slice(separator + 1);
  return isItemTagPrefix(prefix) && SLUG_PATTERN.test(slug);
}

/**
 * The safety time limit on every cached API call, in seconds: a missed refresh heals itself
 * (routing-and-rendering.md section 2).
 */
export const CACHE_LIFETIME_SECONDS = {
  /** Lists, settings and menus: one hour. */
  list: 60 * 60,
  /** One game, category, page or post: one day. */
  item: 24 * 60 * 60,
} as const;
