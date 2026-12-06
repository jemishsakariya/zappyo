/**
 * The quarantine bucket's CORS rule (P2-PL-03, AD-0005): browsers on the admin panel and the website send
 * upload parts straight to storage with signed `PUT` URLs, and must read each part's `ETag` to finish a
 * multipart upload. No other origin, method or bucket is allowed.
 */
import type { BucketCorsRule } from '@zappyo/storage';

/** How long a browser may remember the answer to a preflight request. */
const PREFLIGHT_CACHE_SECONDS = 3_600;

export function quarantineCorsRules(origins: {
  adminOrigin: string;
  webOrigin: string;
}): BucketCorsRule[] {
  return [
    {
      allowedOrigins: [origins.adminOrigin, origins.webOrigin],
      allowedMethods: ['PUT'],
      // A signed part upload sends only Content-Type and Content-Length, which the signature covers.
      allowedHeaders: ['content-type'],
      exposeHeaders: ['ETag'],
      maxAgeSeconds: PREFLIGHT_CACHE_SECONDS,
    },
  ];
}
