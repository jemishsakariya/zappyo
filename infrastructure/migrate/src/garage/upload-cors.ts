/**
 * The quarantine bucket's CORS rule (P2-PL-03, AD-0005): browsers on the admin panel and the website send
 * upload parts straight to storage with signed `PUT` URLs, and must read each part's `ETag` to finish a
 * multipart upload. No other origin, method or bucket is allowed. Production allows exactly the website's and
 * the admin panel's origins (storage-setup.ts); local development and CI may also allow the origins the
 * browser tests run on (`STORAGE_UPLOAD_TEST_ORIGINS`, read by `pnpm storage:bootstrap`).
 */
import type { BucketCorsRule } from '@zappyo/storage';

/** How long a browser may remember the answer to a preflight request. */
const PREFLIGHT_CACHE_SECONDS = 3_600;

export function quarantineCorsRules(origins: {
  adminOrigin: string;
  webOrigin: string;
  /** The origins the browser tests run on. */
  testOrigins?: readonly string[];
}): BucketCorsRule[] {
  return [
    {
      allowedOrigins: [
        ...new Set([origins.adminOrigin, origins.webOrigin, ...(origins.testOrigins ?? [])]),
      ],
      allowedMethods: ['PUT'],
      // A signed part upload sends only Content-Type and Content-Length, which the signature covers.
      allowedHeaders: ['content-type'],
      exposeHeaders: ['ETag'],
      maxAgeSeconds: PREFLIGHT_CACHE_SECONDS,
    },
  ];
}

/**
 * `STORAGE_UPLOAD_TEST_ORIGINS`: origins separated by commas, such as `http://localhost:3101`. Throws on a
 * value that is not a bare `http(s)` origin.
 */
export function originsFromList(value: string | undefined): string[] {
  const entries = (value ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '');
  return entries.map((entry) => {
    const url = URL.canParse(entry) ? new URL(entry) : null;
    if (url === null || !['http:', 'https:'].includes(url.protocol) || url.origin !== entry) {
      throw new Error(
        `STORAGE_UPLOAD_TEST_ORIGINS: "${entry}" is not an origin like http://localhost:3101.`,
      );
    }
    return entry;
  });
}
