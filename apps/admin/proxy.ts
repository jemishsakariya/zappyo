/**
 * Runs before every admin page render: creates the request's CSP nonce and sends the Content Security
 * Policy (kyp/adminpanel/security.md section 4). Next.js reads the policy from the request headers and
 * puts the nonce on its own scripts; the root layout reads `x-nonce` for ours. The headers that never
 * change are set in `next.config.ts`.
 */
import { type NextRequest, NextResponse } from 'next/server';

import { getEnv } from '@/lib/env';
import {
  buildContentSecurityPolicy,
  CONTENT_SECURITY_POLICY_HEADER,
  createNonce,
  isSecureOrigin,
  NONCE_HEADER,
} from '@/lib/security-headers';

export function proxy(request: NextRequest): NextResponse {
  const env = getEnv();
  const nonce = createNonce();
  const policy = buildContentSecurityPolicy({
    nonce,
    development: env.environment === 'development',
    secureOrigin: isSecureOrigin(env.adminOrigin),
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(NONCE_HEADER, nonce);
  requestHeaders.set(CONTENT_SECURITY_POLICY_HEADER, policy);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set(CONTENT_SECURITY_POLICY_HEADER, policy);
  return response;
}

export const config = {
  matcher: [
    {
      // Pages only: not the API, built files, images or the favicon.
      source: '/((?!api/|_next/static|_next/image|favicon.ico).*)',
      // Link prefetches reuse the policy of the page that made them.
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
