import { logServerWarning } from '@/lib/server-log';
import { ApiError } from '@/services/api-errors';

/** How long caches may keep a sitemap or `robots.txt`; the website's own cache refreshes by tag. */
const CRAWLER_FILE_MAX_AGE_SECONDS = 600;
/** When a crawler should come back if the API gave no time of its own. */
const DEFAULT_RETRY_AFTER_SECONDS = 600;

/** A sitemap or `robots.txt` answer. */
export function crawlerFileResponse(body: string, contentType: string): Response {
  return new Response(body, {
    headers: {
      'content-type': contentType,
      'cache-control': `public, max-age=${String(CRAWLER_FILE_MAX_AGE_SECONDS)}`,
    },
  });
}

/**
 * The answer when the data cannot be read: `503` with `Retry-After`, never cached, so a crawler comes back
 * later instead of dropping the URLs. This is also the answer in maintenance mode, where the API answers
 * `503` with its own `Retry-After` (decision 0025 point 5).
 */
export function crawlerFileUnavailable(what: string, error: unknown): Response {
  logServerWarning(`${what} not served`, { error: String(error) });
  const retryAfter =
    error instanceof ApiError && error.retryAfterSeconds !== null
      ? error.retryAfterSeconds
      : DEFAULT_RETRY_AFTER_SECONDS;
  return new Response('Service unavailable. Please try again later.\n', {
    status: 503,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
      'retry-after': String(retryAfter),
    },
  });
}
