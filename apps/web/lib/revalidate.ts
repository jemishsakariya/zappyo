import { createHash, timingSafeEqual } from 'node:crypto';

import { REVALIDATE_SECRET_HEADER, RevalidateRequestSchema } from '@zappyo/validation';

import { isKnownCacheTag, type CacheTag } from './cache-tags';

/*
 * The logic of `POST /internal/revalidate` (kyp/frontend/routing-and-rendering.md section 2). The route
 * passes in the secret and the function that refreshes one tag, so this file can be tested without Next.js.
 */

type RevalidateDependencies = {
  /** The shared `REVALIDATE_SECRET`. */
  secret: string;
  /** Refreshes one tag (Next.js `revalidateTag`). */
  refreshTag: (tag: CacheTag) => void;
};

/** Compares two secrets in constant time. Hashing first makes both sides the same length. */
export function secretsMatch(given: string | null, expected: string): boolean {
  if (given === null) {
    return false;
  }
  const digest = (value: string): Buffer => createHash('sha256').update(value, 'utf8').digest();
  return timingSafeEqual(digest(given), digest(expected));
}

function errorResponse(status: number, code: string, message: string, details?: unknown): Response {
  return Response.json(
    { error: { code, message, ...(details === undefined ? {} : { details }) } },
    { status, headers: { 'cache-control': 'no-store' } },
  );
}

async function readJson(request: Request): Promise<unknown> {
  try {
    const body: unknown = await request.json();
    return body;
  } catch {
    return undefined;
  }
}

/** Checks the secret and the tags, refreshes each tag once, and answers with the list refreshed. */
export async function handleRevalidate(
  request: Request,
  { secret, refreshTag }: RevalidateDependencies,
): Promise<Response> {
  if (!secretsMatch(request.headers.get(REVALIDATE_SECRET_HEADER), secret)) {
    return errorResponse(401, 'UNAUTHENTICATED', 'The revalidation secret is missing or wrong.');
  }

  const parsed = RevalidateRequestSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return errorResponse(400, 'VALIDATION_ERROR', 'The body must be { "tags": [ … ] }.');
  }

  const tags = [...new Set(parsed.data.tags)];
  const unknownTags = tags.filter((tag) => !isKnownCacheTag(tag));
  if (unknownTags.length > 0) {
    return errorResponse(400, 'VALIDATION_ERROR', 'Some tags are not known.', { unknownTags });
  }

  const refreshed = tags.filter(isKnownCacheTag);
  for (const tag of refreshed) {
    refreshTag(tag);
  }
  return Response.json({ refreshed }, { headers: { 'cache-control': 'no-store' } });
}
