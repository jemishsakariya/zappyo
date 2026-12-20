/**
 * P8-BE-03: the paths meant for our own containers are refused on every host, also in their /api/ form and
 * when spelled to slip past a simple match, and Swagger UI is never served (kyp/security.md section 5).
 */
import { describe, expect, it } from 'vitest';

import { readOutsideTarget } from './config/target.js';
import { send, tlsHandshakeIsRefused } from './support/http.js';

const target = readOutsideTarget();
const { hosts } = target;

const HOSTS: ReadonlyArray<{ kind: string; host: string }> = [
  { kind: 'website', host: hosts.web },
  { kind: 'admin panel', host: hosts.admin },
  { kind: 'assets host', host: hosts.assets },
  { kind: 'upload host', host: hosts.uploads },
  { kind: 'game host', host: `${target.sampleGameKey}.${hosts.gameDomain}` },
  { kind: 'preview host', host: `preview-${target.sampleGameKey}.${hosts.gameDomain}` },
];

const PRIVATE_PATHS = [
  '/internal/health',
  '/internal/game-origin-check',
  '/internal/preview-check',
  '/health/live',
  '/health/ready',
  '/docs',
  '/docs/',
  '/docs/json',
  '/docs/static/index.html',
  '/api/internal/health',
  '/api/internal/game-origin-check',
  '/api/health/live',
  '/api/health/ready',
  '/api/docs',
  '/api/docs/json',
  // Spellings that must not get round the rule.
  '/%69nternal/health',
  '//internal/health',
  '/api//health/ready',
  '/api/%64ocs',
  '/INTERNAL/health',
  '/api/v1/../internal/health',
  '/internal/health?x=1',
];

describe.each(HOSTS)('$kind', ({ host }) => {
  it.each(PRIVATE_PATHS)('refuses %s', async (path) => {
    const answer = await send(target, host, path);

    expect(answer.status).toBe(404);
    expect(answer.body).not.toMatch(/swagger|openapi|"status"\s*:/i);
  });
});

describe('Swagger UI', () => {
  it.each([hosts.web, hosts.admin])('is not served on %s, with or without /api', async (host) => {
    for (const path of ['/docs', '/api/docs', '/api/docs/static/index.html', '/api/v1/docs']) {
      const answer = await send(target, host, path);
      expect(answer.status).toBe(404);
      expect(answer.body.toLowerCase()).not.toContain('swagger');
    }
  });
});

describe('unknown host names', () => {
  it.each([
    'zappyo-quarantine.web.garage.localhost',
    'zappyo-games.web.garage.localhost',
    'localhost',
    `unknown-name.${hosts.web}`,
  ])('get no TLS session for %s', async (serverName) => {
    expect(await tlsHandshakeIsRefused(target, serverName)).toBe(true);
  });

  it('cannot reach a Garage bucket by naming it in the Host header', async () => {
    const answer = await send(target, hosts.assets, '/', {
      headers: { host: `${target.quarantineBucket}.web.garage.localhost` },
    });

    expect(answer.status).toBeGreaterThanOrEqual(400);
    expect(answer.status).toBeLessThan(500);
  });
});
