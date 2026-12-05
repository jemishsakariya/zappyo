import { z } from 'zod';

/*
 * The website's cache refresh endpoint, `POST /internal/revalidate` (kyp/backend/caching.md section 7,
 * kyp/frontend/routing-and-rendering.md section 2). The worker calls it after an admin change; the website
 * answers it. Both sides use these definitions.
 */

/** The header that carries the shared `REVALIDATE_SECRET`. */
export const REVALIDATE_SECRET_HEADER = 'x-revalidate-secret';

/** Next.js refuses tags longer than this. */
export const CACHE_TAG_MAX_LENGTH = 256;

/** At most this many tags in one call; bulk actions combine their tags into one call. */
export const REVALIDATE_MAX_TAGS = 100;

/** The body: the tags to refresh. Whether each tag is a known one is checked by the website. */
export const RevalidateRequestSchema = z.strictObject({
  tags: z.array(z.string().min(1).max(CACHE_TAG_MAX_LENGTH)).min(1).max(REVALIDATE_MAX_TAGS),
});

/** The answer: the tags that were refreshed, without duplicates. */
export const RevalidateResponseSchema = z.object({
  refreshed: z.array(z.string()),
});

export type RevalidateRequest = z.infer<typeof RevalidateRequestSchema>;
export type RevalidateResponse = z.infer<typeof RevalidateResponseSchema>;
