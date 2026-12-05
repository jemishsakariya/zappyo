/**
 * Next.js settings for the admin panel. In development the `dev` and `start` scripts load the repository's
 * root `.env` (one environment file for every app); production sets real environment variables.
 */
import path from 'node:path';

import type { NextConfig } from 'next';

import { staticSecurityHeaders } from './lib/security-headers';

/**
 * Where `/api/*` goes when the admin panel itself receives it: in local development and tests only. In
 * production the reverse proxy sends `/api/*` to the API before it reaches the admin panel
 * (kyp/architecture.md), and this development helper is off (kyp/adminpanel/security.md section 13).
 */
const apiRewriteTarget =
  process.env.ADMIN_API_REWRITE === 'true' ? (process.env.API_INTERNAL_URL ?? null) : null;

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The Docker image runs the self-contained server Next.js writes to `.next/standalone`
  // (infrastructure/docker/). Tracing starts at the repository root, so the internal packages are included.
  output: 'standalone',
  outputFileTracingRoot: path.join(import.meta.dirname, '../..'),
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  headers() {
    // Every response. Fixed when the app is built, so nothing here depends on the environment: the Content
    // Security Policy and HSTS are per request and set in proxy.ts.
    return Promise.resolve([{ source: '/:path*', headers: staticSecurityHeaders() }]);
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
