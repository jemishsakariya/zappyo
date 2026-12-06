/**
 * The external game URL check (kyp/backend/game-pipeline.md section 12): HTTPS, a trusted domain, a public
 * address (through `safeFetch`), a `200` HTML page, and headers that let our website frame it. We follow the
 * site's own embedding rules exactly as a browser would; we never try to get around them.
 */
import type { IncomingHttpHeaders } from 'node:http';

import type { ExternalCheckFailure, ExternalCheckStatus } from '@zappyo/validation';

import { safeFetch, type SafeFetchOptions } from '../../common/http/safe-fetch.js';

export interface ExternalCheckResult {
  status: ExternalCheckStatus;
  failure: ExternalCheckFailure | null;
  /** What the admin reads; `null` when the URL passed. */
  reason: string | null;
}

/** True when `host` is a trusted domain or one of its subdomains. */
export function isTrustedHost(host: string, trustedDomains: readonly string[]): boolean {
  const name = host.toLowerCase().replace(/\.$/, '');
  return trustedDomains.some((domain) => name === domain || name.endsWith(`.${domain}`));
}

function headerValues(headers: IncomingHttpHeaders, name: string): string[] {
  const value = headers[name];
  if (value === undefined) {
    return [];
  }
  return Array.isArray(value) ? value : [value];
}

/** CSP "scheme-part matches": the same scheme, or `http:` for a page we serve over `https:`. */
function schemeMatches(theirs: string, ours: string): boolean {
  return theirs === ours || (theirs === 'http:' && ours === 'https:');
}

function portOf(origin: URL): string {
  if (origin.port !== '') {
    return origin.port;
  }
  return origin.protocol === 'http:' ? '80' : '443';
}

/** Whether one `frame-ancestors` source expression allows `origin` (CSP Level 3, "matches a source"). */
export function sourceAllows(source: string, origin: URL): boolean {
  const expression = source.toLowerCase();
  if (expression === '*') {
    // `*` matches every network scheme; our website is served over https.
    return true;
  }
  if (/^[a-z][a-z0-9+.-]*:$/.test(expression)) {
    return schemeMatches(expression, origin.protocol);
  }
  if (expression.startsWith("'")) {
    // 'none', and 'self' (the framed site's own origin, never ours).
    return false;
  }
  const match = /^(?:([a-z][a-z0-9+.-]*):\/\/)?(\*\.)?([a-z0-9.-]+)(?::(\d+|\*))?(?:\/.*)?$/.exec(
    expression,
  );
  if (match === null) {
    return false;
  }
  const [, scheme, wildcard, host = '', port] = match;
  if (scheme !== undefined && !schemeMatches(`${scheme}:`, origin.protocol)) {
    return false;
  }
  const ourHost = origin.hostname.toLowerCase();
  const hostMatches = wildcard === undefined ? ourHost === host : ourHost.endsWith(`.${host}`);
  if (!hostMatches) {
    return false;
  }
  if (port === undefined) {
    // No port: only our scheme's default port matches, which `URL` leaves empty.
    return origin.port === '';
  }
  return port === '*' || port === portOf(origin);
}

/**
 * Whether the response headers let `webOrigin` frame the page. `Content-Security-Policy: frame-ancestors`
 * wins when present (every policy that has it must allow us); otherwise `X-Frame-Options`, where `DENY`,
 * `SAMEORIGIN` and an `ALLOW-FROM` for another site refuse. A report-only policy changes nothing.
 */
export function allowsFraming(headers: IncomingHttpHeaders, webOrigin: string): boolean {
  const origin = new URL(webOrigin);
  // Several policies arrive joined by commas; each is a list of directives split by semicolons.
  const policies = headerValues(headers, 'content-security-policy').flatMap((value) =>
    value.split(','),
  );
  const ancestorLists = policies.flatMap((policy) => {
    const directive = policy
      .split(';')
      .map((part) => part.trim().split(/\s+/))
      .find(([name]) => name?.toLowerCase() === 'frame-ancestors');
    return directive === undefined ? [] : [directive.slice(1)];
  });
  if (ancestorLists.length > 0) {
    return ancestorLists.every((sources) => sources.some((source) => sourceAllows(source, origin)));
  }
  const frameOptions = headerValues(headers, 'x-frame-options')
    .flatMap((value) => value.split(','))
    .map((value) => value.trim().toLowerCase())
    .filter((value) => value !== '');
  return frameOptions.every((value) => {
    if (value === 'deny' || value === 'sameorigin') {
      return false;
    }
    if (value.startsWith('allow-from')) {
      const allowed = value.slice('allow-from'.length).trim();
      try {
        return new URL(allowed).origin === origin.origin;
      } catch {
        return false;
      }
    }
    // Browsers ignore any other value.
    return true;
  });
}

function isHtml(headers: IncomingHttpHeaders): boolean {
  const type = (headers['content-type'] ?? '').split(';')[0]?.trim().toLowerCase();
  return type === 'text/html' || type === 'application/xhtml+xml';
}

export interface ExternalCheckOptions {
  trustedDomains: readonly string[];
  /** The website's origin, which must be allowed to frame the page. */
  webOrigin: string;
  /** Defaults: 10 seconds and 5 redirects. Tests add their own resolver and certificate. */
  fetch?: Partial<Omit<SafeFetchOptions, 'isAllowedHost'>>;
}

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_REDIRECTS = 5;

export async function checkExternalPage(
  address: string,
  { trustedDomains, webOrigin, fetch = {} }: ExternalCheckOptions,
): Promise<ExternalCheckResult> {
  const answer = await safeFetch(address, {
    timeoutMs: DEFAULT_TIMEOUT_MS,
    maxRedirects: DEFAULT_MAX_REDIRECTS,
    ...fetch,
    isAllowedHost: (host) => isTrustedHost(host, trustedDomains),
  });
  if (!answer.ok) {
    return {
      status: answer.failure === 'UNREACHABLE' ? 'UNREACHABLE' : 'INVALID',
      failure: answer.failure,
      reason: answer.message,
    };
  }
  if (answer.status !== 200) {
    const isTemporary = answer.status >= 500 || answer.status === 429;
    return {
      status: isTemporary ? 'UNREACHABLE' : 'INVALID',
      failure: 'BAD_STATUS',
      reason: `The page answered ${String(answer.status)} instead of 200.`,
    };
  }
  if (!isHtml(answer.headers)) {
    return {
      status: 'INVALID',
      failure: 'NOT_HTML',
      reason: 'The address does not lead to a web page (HTML).',
    };
  }
  if (!allowsFraming(answer.headers, webOrigin)) {
    return {
      status: 'INVALID',
      failure: 'EMBEDDING_REFUSED',
      reason:
        'This site does not allow its games to be embedded. Ask the owner for an embeddable link.',
    };
  }
  return { status: 'VALID', failure: null, reason: null };
}
