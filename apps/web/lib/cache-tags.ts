/*
 * The website's cache tags (kyp/frontend/routing-and-rendering.md section 2). The tags themselves live in
 * `@zappyo/validation`, shared with the API's cache invalidator; this file adds the website's time limits.
 */
export { cacheTags, isKnownCacheTag, type CacheTag } from '@zappyo/validation';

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
