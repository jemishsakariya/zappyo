import {
  dataOf,
  PublicFaqGroupSchema,
  type PublicFaqGroup,
  type PublicFaqScope,
} from '@zappyo/validation';
import { z } from 'zod';

import { CACHE_LIFETIME_SECONDS, cacheTags } from '@/lib/cache-tags';

import { cachedRead } from './catalog-request';

/**
 * `GET /v1/faqs?scope=`: the visible groups of the site FAQ (`GLOBAL`) or the developer FAQ, each with its
 * visible questions, in the admins' order. Cached under `faqs`, which only these groups refresh (a game's
 * or a category's FAQ comes with the game or category).
 */
export async function listFaqGroups(scope: PublicFaqScope): Promise<PublicFaqGroup[]> {
  const response = await cachedRead(
    '/v1/faqs',
    dataOf(z.array(PublicFaqGroupSchema)),
    [cacheTags.faqs()],
    CACHE_LIFETIME_SECONDS.list,
    { scope },
  );
  return response.data;
}
