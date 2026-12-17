/**
 * Runs before every admin page render:
 *
 * 1. Guard layer 1 (kyp/adminpanel/roles-and-permissions.md section 5): a page that needs a session and
 *    a request without the session cookie go straight to `/login?next=<page>`. The cookie is not trusted
 *    here, only noticed; the panel layout checks the real session with the API.
 * 2. The request's CSP nonce and Content Security Policy (kyp/adminpanel/security.md section 4). Next.js
 *    reads the policy from the request headers and puts the nonce on its own scripts; the root layout
 *    reads `x-nonce` for ours. HSTS too, as it depends on `ADMIN_ORIGIN`. The headers that never change
 *    are set in `next.config.ts`. Only a build's preview page may frame the game hosts.
 */
import { type NextRequest, NextResponse } from 'next/server';

import { ingestOriginOf } from '@zappyo/monitoring';

import { getEnv } from '@/lib/env';
import { isPublicPath } from '@/lib/public-paths';
import { REQUEST_PATH_HEADER, requestPathOf } from '@/lib/request-path';
import { isPreviewPath, routes } from '@/lib/routes';
import {
  buildContentSecurityPolicy,
  CONTENT_SECURITY_POLICY_HEADER,
  createNonce,
  isSecureOrigin,
  NONCE_HEADER,
  STRICT_TRANSPORT_SECURITY_HEADER,
  strictTransportSecurityFor,
} from '@/lib/security-headers';
import { adminSessionCookieName } from '@/lib/session-cookie';

/** The error tracker's ingest origin for `connect-src`, only while a DSN is set. */
function monitoringSourcesOf(dsn: string | null): string[] {
  const origin = dsn === null ? null : ingestOriginOf(dsn);
  return origin === null ? [] : [origin];
}

export function proxy(request: NextRequest): NextResponse {
  const env = getEnv();
  const path = requestPathOf(request.nextUrl);

  if (
    !isPublicPath(request.nextUrl.pathname) &&
    !request.cookies.has(adminSessionCookieName(env.adminOrigin))
  ) {
    return NextResponse.redirect(new URL(routes.login(path), env.adminOrigin));
  }

  const nonce = createNonce();
  const policy = buildContentSecurityPolicy({
    nonce,
    development: env.environment === 'development',
    secureOrigin: isSecureOrigin(env.adminOrigin),
    storageUploadOrigin: env.storageUploadOrigin,
    mediaOrigin: env.mediaOrigin,
    frameSources: isPreviewPath(request.nextUrl.pathname) ? [env.gameFrameSource] : [],
    monitoringSources: monitoringSourcesOf(env.monitoring.dsn),
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(NONCE_HEADER, nonce);
  requestHeaders.set(CONTENT_SECURITY_POLICY_HEADER, policy);
  requestHeaders.set(REQUEST_PATH_HEADER, path);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set(CONTENT_SECURITY_POLICY_HEADER, policy);
  const hsts = strictTransportSecurityFor(env.adminOrigin);
  if (hsts !== null) {
    response.headers.set(STRICT_TRANSPORT_SECURITY_HEADER, hsts);
  }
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
