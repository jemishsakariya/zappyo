/**
 * Next.js settings for the admin panel. In development the `dev` and `start` scripts load the repository's
 * root `.env` (one environment file for every app); production sets real environment variables.
 */
import type { NextConfig } from 'next';

import { isSecureOrigin, staticSecurityHeaders } from './lib/security-headers';

/**
 * Where `/api/*` goes when the admin panel itself receives it: in local development and tests only. In
 * production the reverse proxy sends `/api/*` to the API before it reaches the admin panel
 * (kyp/architecture.md), and this development helper is off (kyp/adminpanel/security.md section 13).
 */
const apiRewriteTarget =
  process.env.ADMIN_API_REWRITE === 'true' ? (process.env.API_INTERNAL_URL ?? null) : null;

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  headers() {
    // Every response; the Content Security Policy is per request and set in proxy.ts.
    const headers = staticSecurityHeaders({
      secureOrigin: isSecureOrigin(process.env.ADMIN_ORIGIN),
    });
    return Promise.resolve([{ source: '/:path*', headers }]);
  },
  rewrites() {
    return Promise.resolve(
      apiRewriteTarget === null
        ? []
        : [{ source: '/api/:path*', destination: `${apiRewriteTarget}/:path*` }],
    );
  },
};

export default nextConfig;
