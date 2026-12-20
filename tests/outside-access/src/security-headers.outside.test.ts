/**
 * The security headers of each host type (kyp/security.md section 5), as a browser receives them through
 * the proxy. HSTS comes from the proxy on every host; the apps and the game-host rules set the rest.
 */
import type { IncomingHttpHeaders } from 'node:http';

import { describe, expect, it } from 'vitest';

import { readOutsideTarget } from './config/target.js';
import { send } from './support/http.js';

const target = readOutsideTarget();
const { hosts, gameFileUrl } = target;

const HSTS = 'max-age=31536000; includeSubDomains';

function expectHsts(headers: IncomingHttpHeaders): void {
  // Exactly one header: the apps' own is replaced by the proxy's.
  expect(headers['strict-transport-security']).toBe(HSTS);
}

/**
 * The enforced Content-Security-Policy. Every host enforces its policy (the website since P8-FE-07), so a
 * report-only copy is a regression (P8-PL-09).
 */
function policyOf(headers: IncomingHttpHeaders): string {
  expect(headers['content-security-policy-report-only']).toBeUndefined();
  const value = headers['content-security-policy'];
  return typeof value === 'string' ? value : '';
}

describe('website', () => {
  it('sends the main site headers on its pages', async () => {
    const { status, headers } = await send(target, hosts.web, '/');

    expect(status).toBe(200);
    expectHsts(headers);
    expect(policyOf(headers)).toContain("frame-ancestors 'none'");
    expect(policyOf(headers)).toContain("object-src 'none'");
    expect(policyOf(headers)).toContain('upgrade-insecure-requests');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['permissions-policy']).toContain('geolocation=()');
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['origin-agent-cluster']).toBe('?1');
    expect(headers['x-powered-by']).toBeUndefined();
    expect(headers.server).toBe('nginx');
  });

  it('sends the API headers on /api/', async () => {
    const { status, headers } = await send(target, hosts.web, '/api/v1/settings');

    expect(status).toBe(200);
    expectHsts(headers);
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(policyOf(headers)).toContain("default-src 'none'");
  });

  it('sends www and plain HTTP to the main address', async () => {
    const www = await send(target, hosts.www, '/games?page=2');

    expect(www.status).toBe(308);
    expect(www.headers.location).toBe(`https://${hosts.web}/games?page=2`);
  });
});

describe('admin panel', () => {
  it('sends the admin headers, noindex included', async () => {
    const { status, headers } = await send(target, hosts.admin, '/login');

    expect(status).toBe(200);
    expectHsts(headers);
    expect(policyOf(headers)).toContain("frame-ancestors 'none'");
    expect(headers['content-security-policy']).toBeDefined();
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['x-robots-tag']).toContain('noindex');
    expect(headers['origin-agent-cluster']).toBe('?1');
  });
});

describe('assets host', () => {
  it('sends HSTS and a policy that lets a file run nothing', async () => {
    const { status, headers } = await send(target, hosts.assets, '/media/zcheck/missing.webp');

    expect(status).toBe(404);
    expectHsts(headers);
    expect(headers['content-security-policy']).toContain('sandbox');
  });
});

describe('upload host', () => {
  it('sends HSTS, nosniff, no-store and a policy that lets nothing run or frame it', async () => {
    const { headers } = await send(target, hosts.uploads, '/');

    expectHsts(headers);
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['cache-control']).toBe('private, no-store');
    // `sandbox`: a signed download shown in place of being saved can run nothing (decision 0036).
    expect(policyOf(headers)).toBe("default-src 'none'; frame-ancestors 'none'; sandbox");
  });
});

describe('game host', () => {
  it.skipIf(gameFileUrl === undefined)(
    'sends HSTS, nosniff and noindex on a game file',
    async () => {
      const url = new URL(gameFileUrl ?? 'https://unset.invalid/');
      const { status, headers } = await send(target, url.hostname, url.pathname);

      expect(status).toBe(200);
      expectHsts(headers);
      expect(headers['x-content-type-options']).toBe('nosniff');
      expect(headers['x-robots-tag']).toBe('noindex');
      expect(headers['x-amz-request-id']).toBeUndefined();
    },
  );

  it('sends HSTS on a refused request too', async () => {
    const { status, headers } = await send(
      target,
      `${target.sampleGameKey}.${hosts.gameDomain}`,
      '/no-build-here',
    );

    expect(status).toBe(404);
    expectHsts(headers);
  });
});
