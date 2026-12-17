/**
 * Makes cached catalogue data stale everywhere, as the API's cache invalidator does after an admin save:
 * the API's Redis copies (by group version, decision BE-0019) and the website's cache tags.
 */
import { REVALIDATE_SECRET_HEADER } from '@zappyo/validation';
import type { APIRequestContext } from '@playwright/test';
import { Redis } from 'ioredis';

import { revalidateSecret } from './backend-state';
import { optionalEnv, requiredEnv } from './database';

/** The website tags these helpers refresh, and the API's cached-read groups behind each. */
const GROUPS_OF_TAG = {
  home: ['homepage'],
  categories: ['categories'],
  games: ['games:list', 'search:suggest'],
  seo: ['seo'],
  navigation: ['navigation'],
  settings: ['settings', 'seo'],
  ads: ['ads'],
} as const;

export type RefreshableTag = keyof typeof GROUPS_OF_TAG;

export async function refreshCaches(
  request: APIRequestContext,
  tags: readonly RefreshableTag[],
): Promise<void> {
  const redis = new Redis(requiredEnv('REDIS_URL'), { lazyConnect: true, maxRetriesPerRequest: 1 });
  await redis.connect();
  try {
    // The API's key prefix names its environment; the tests' API runs as development locally.
    for (const environment of ['dev', 'test']) {
      for (const group of tags.flatMap((tag) => GROUPS_OF_TAG[tag])) {
        await redis.incr(`zappyo:${environment}:cache:version:${group}`);
      }
    }
  } finally {
    redis.disconnect();
  }
  await revalidateWebsiteTags(request, tags);
}

/**
 * Refreshes website cache tags only, for content the API does not keep in Redis (a CMS page by its
 * `page:{slug}` tag, a blog post). The route is the website's own: behind the production proxy, which
 * refuses `/internal/`, the release stack's tests reach it on the website's port (`E2E_WEB_INTERNAL_URL`,
 * decision 0034); otherwise on the page's own origin.
 */
export async function revalidateWebsiteTags(
  request: APIRequestContext,
  tags: readonly string[],
): Promise<void> {
  const internalUrl = optionalEnv('E2E_WEB_INTERNAL_URL');
  const path = '/internal/revalidate';
  const response = await request.post(internalUrl === undefined ? path : `${internalUrl}${path}`, {
    data: { tags },
    headers: { [REVALIDATE_SECRET_HEADER]: revalidateSecret() },
  });
  if (response.status() !== 200) {
    throw new Error(`Revalidation answered ${String(response.status())}.`);
  }
}
