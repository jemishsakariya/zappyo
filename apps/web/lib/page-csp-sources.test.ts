import { describe, expect, it } from 'vitest';

import { BOT_CHECK_ORIGIN, pageCspSources } from './page-csp-sources';
import { buildContentSecurityPolicy, NO_PAGE_SOURCES } from './security-headers';

const UPLOAD_ORIGIN = 'https://upload.zappyo.games';

function sourcesOf(pathname: string) {
  return pageCspSources(pathname, { storageUploadOrigin: UPLOAD_ORIGIN });
}

/** The page's policy as a map from directive name to its sources. */
function policyOf(pathname: string): Map<string, string[]> {
  const policy = buildContentSecurityPolicy({
    nonce: 'abc123==',
    development: false,
    imageSources: ['https://media.zappyo.games'],
    frameSources: ['https://*.play.zappyo.games'],
    pageSources: sourcesOf(pathname),
    reportOnly: true,
  });
  return new Map(
    policy.split('; ').map((directive) => {
      const [name = '', ...sources] = directive.split(' ');
      return [name, sources];
    }),
  );
}

describe('pageCspSources', () => {
  it('gives the submission form the widget and the upload origin', () => {
    const policy = policyOf('/submit-game');
    expect(policy.get('script-src')).toEqual(["'self'", "'nonce-abc123=='", BOT_CHECK_ORIGIN]);
    expect(policy.get('frame-src')).toEqual(['https://*.play.zappyo.games', BOT_CHECK_ORIGIN]);
    expect(policy.get('connect-src')).toEqual(["'self'", UPLOAD_ORIGIN]);
  });

  it('gives the status page the upload origin and no widget', () => {
    expect(sourcesOf('/submit-game/status')).toEqual({
      scriptSources: [],
      frameSources: [],
      connectSources: [UPLOAD_ORIGIN],
    });
  });

  it.each([
    '/submit-game/verify',
    '/contact-us',
    '/register',
    '/games/space-run',
    '/internal/gallery/bot-check',
  ])('gives %s the widget and no upload origin', (pathname) => {
    expect(sourcesOf(pathname)).toEqual({
      scriptSources: [BOT_CHECK_ORIGIN],
      frameSources: [BOT_CHECK_ORIGIN],
      connectSources: [],
    });
  });

  it('reads a path with a trailing slash like the same path without one', () => {
    expect(sourcesOf('/contact-us/')).toEqual(sourcesOf('/contact-us'));
    expect(sourcesOf('/games/space-run/')).toEqual(sourcesOf('/games/space-run'));
  });

  it.each([
    '/',
    '/games',
    '/games/space-run/more',
    '/login',
    '/account',
    '/category/puzzle',
    '/submit-game-tips',
    '/blog/how-we-review',
    '/about-us',
    '/internal/gallery',
  ])('adds nothing to %s', (pathname) => {
    expect(sourcesOf(pathname)).toBe(NO_PAGE_SOURCES);
    const policy = policyOf(pathname);
    expect(policy.get('script-src')).not.toContain(BOT_CHECK_ORIGIN);
    expect(policy.get('frame-src')).not.toContain(BOT_CHECK_ORIGIN);
    expect(policy.get('connect-src')).toEqual(["'self'"]);
  });
});
