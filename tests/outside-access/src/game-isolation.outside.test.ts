/**
 * Decision 0039: games are served one label under the registered domain ({gameKey}.zappyo.games), next to
 * the website and the admin panel. They are the same site as far as browsers are concerned, so these
 * checks prove from the outside that the separation the proxy and the API keep still holds:
 *
 * - the one free wildcard certificate covers every game and preview host, and a name two labels deep is
 *   refused before any certificate is shown;
 * - a game host serves game files only: no website page, no API and no admin path;
 * - a game host serves its own game's builds only;
 * - the API gives a game origin nothing: no CORS answer, and a change from it is refused;
 * - nothing a game host answers sets a cookie.
 *
 * The session cookie's `__Host-` prefix is checked in player-access.outside.test.ts, which signs players in.
 */
import { describe, expect, it } from 'vitest';

import { readOutsideTarget } from './config/target.js';
import { send, tlsHandshakeIsRefused } from './support/http.js';

const target = readOutsideTarget();
const { hosts, gameFileUrl } = target;
const gameHost = `${target.sampleGameKey}.${hosts.gameDomain}`;
const previewHost = `preview-${target.sampleGameKey}.${hosts.gameDomain}`;
const gameOrigin = `https://${gameHost}`;

describe('game hosts under the registered domain', () => {
  it.each([gameHost, previewHost])(
    'shows %s a certificate that verifies (the wildcard covers it)',
    async (host) => {
      // `send` always checks the certificate and the host name; a failed check rejects.
      const answer = await send(target, host, '/');

      // Refused (a preview without its token is 403), but answered over a verified connection.
      expect([403, 404]).toContain(answer.status);
    },
  );

  it.each([
    `${target.sampleGameKey}.play.${hosts.gameDomain}`,
    `admin.${target.sampleGameKey}.${hosts.gameDomain}`,
    `preview-${target.sampleGameKey}.play.${hosts.gameDomain}`,
  ])('refuses the TLS handshake for the deeper name %s', async (host) => {
    expect(await tlsHandshakeIsRefused(target, host)).toBe(true);
  });

  it.each([
    '/',
    '/login',
    '/games',
    '/api/v1/settings',
    '/api/v1/admin/auth/session',
    '/v1/settings',
  ])('serves no website, admin or API path on a game host: %s', async (path) => {
    for (const host of [gameHost, previewHost]) {
      const answer = await send(target, host, path);

      // A game host knows only /{buildId}/<file> (404 otherwise); a preview host only
      // /{token}/{buildId}/<file>, and refuses anything else as a bad token (403).
      expect(answer.status).toBe(host === gameHost ? 404 : 403);
      expect(answer.headers['set-cookie']).toBeUndefined();
      expect(answer.body).not.toContain('"data"');
    }
  });

  it.skipIf(gameFileUrl === undefined)(
    "serves a game's files on its own host and on no other game's host",
    async () => {
      const url = new URL(gameFileUrl ?? '');
      const own = await send(target, url.host, url.pathname);
      const other = await send(target, gameHost, url.pathname);

      expect(own.status).toBe(200);
      expect(own.headers['set-cookie']).toBeUndefined();
      expect(other.status).toBe(404);
    },
  );
});

describe('the API and a game origin', () => {
  it('answers a read from a game origin without CORS, and only to its own origin', async () => {
    const answer = await send(target, hosts.web, '/api/v1/settings', {
      headers: { origin: gameOrigin },
    });

    expect(answer.status).toBe(200);
    expect(answer.headers['access-control-allow-origin']).toBeUndefined();
    expect(answer.headers['access-control-allow-credentials']).toBeUndefined();
    expect(answer.headers['cross-origin-resource-policy']).toBe('same-origin');
  });

  it.each([
    { host: hosts.web, path: '/api/v1/auth/login' },
    { host: hosts.admin, path: '/api/v1/admin/auth/login' },
  ])('refuses a login sent from a game origin to $host', async ({ host, path }) => {
    const body = JSON.stringify({ email: 'nobody@example.org', password: 'not-a-password' });
    const answer = await send(target, host, path, {
      method: 'POST',
      body,
      headers: { 'content-type': 'application/json', origin: gameOrigin },
    });

    expect(answer.status).toBe(403);
    expect(answer.body).toContain('CSRF_FAILED');
    expect(answer.headers['set-cookie']).toBeUndefined();
  });

  it('keeps the admin panel out of every frame, a game page included', async () => {
    const answer = await send(target, hosts.admin, '/login');

    expect(answer.headers['content-security-policy']).toContain("frame-ancestors 'none'");
  });
});
