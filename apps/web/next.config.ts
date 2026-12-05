/**
 * Next.js settings for the public website. In development the `dev` and `start` scripts load the
 * repository's root `.env` (one environment file for every app); production sets real environment variables.
 */
import type { NextConfig } from 'next';

/**
 * Where `/api/*` goes when the website itself receives it: in local development and tests. In production
 * the reverse proxy sends `/api/*` to the API before it reaches the website (kyp/architecture.md).
 */
const apiForRewrites = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  rewrites() {
    return Promise.resolve([{ source: '/api/:path*', destination: `${apiForRewrites}/:path*` }]);
  },
};

export default nextConfig;
