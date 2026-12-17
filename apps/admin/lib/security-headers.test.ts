import { describe, expect, it } from 'vitest';

import {
  buildContentSecurityPolicy,
  createNonce,
  isSecureOrigin,
  staticSecurityHeaders,
  strictTransportSecurityFor,
} from './security-headers';

/** The policy as a map from directive name to its sources. */
function directives(policy: string): Map<string, string[]> {
  return new Map(
    policy.split('; ').map((directive) => {
      const [name = '', ...sources] = directive.split(' ');
      return [name, sources];
    }),
  );
}

const PRODUCTION = {
  nonce: 'abc123==',
  development: false,
  secureOrigin: true,
  storageUploadOrigin: 'https://upload.zappyo.games',
  mediaOrigin: 'https://assets.zappyo.games',
};

describe('buildContentSecurityPolicy', () => {
  it('builds the documented production policy', () => {
    expect(buildContentSecurityPolicy(PRODUCTION)).toBe(
      [
        "default-src 'self'",
        "script-src 'self' 'nonce-abc123=='",
        "style-src 'self' 'nonce-abc123=='",
        "style-src-attr 'unsafe-inline'",
        "img-src 'self' data: blob: https://assets.zappyo.games",
        "font-src 'self'",
        "connect-src 'self' https://upload.zappyo.games",
        "frame-src 'none'",
        "frame-ancestors 'none'",
        "base-uri 'none'",
        "form-action 'self'",
        "object-src 'none'",
        'upgrade-insecure-requests',
      ].join('; '),
    );
  });

  it('never allows inline or eval scripts, and names only our media and upload hosts', () => {
    const policy = directives(buildContentSecurityPolicy(PRODUCTION));
    expect(policy.get('script-src')).toEqual(["'self'", "'nonce-abc123=='"]);
    const hosts = [...policy].flatMap(([name, sources]) =>
      sources.filter((source) => source.includes('://')).map((source) => `${name} ${source}`),
    );
    expect(hosts).toEqual([
      'img-src https://assets.zappyo.games',
      'connect-src https://upload.zappyo.games',
    ]);
  });

  it('allows the error tracker’s ingest host in connect-src only when given (P8-PL-08)', () => {
    const policy = directives(
      buildContentSecurityPolicy({
        ...PRODUCTION,
        monitoringSources: ['https://o1.ingest.sentry.io'],
      }),
    );
    expect(policy.get('connect-src')).toEqual([
      "'self'",
      'https://upload.zappyo.games',
      'https://o1.ingest.sentry.io',
    ]);
  });

  it("relaxes scripts with 'unsafe-eval' and styles with 'unsafe-inline' in development only", () => {
    const policy = directives(buildContentSecurityPolicy({ ...PRODUCTION, development: true }));
    expect(policy.get('script-src')).toEqual(["'self'", "'nonce-abc123=='", "'unsafe-eval'"]);
    expect(policy.get('style-src')).toEqual(["'self'", "'unsafe-inline'"]);
  });

  it('frames only the sources it is given, and nothing by default', () => {
    expect(directives(buildContentSecurityPolicy(PRODUCTION)).get('frame-src')).toEqual(["'none'"]);
    expect(
      directives(buildContentSecurityPolicy({ ...PRODUCTION, frameSources: [] })).get('frame-src'),
    ).toEqual(["'none'"]);
    const preview = buildContentSecurityPolicy({
      ...PRODUCTION,
      frameSources: ['https://*.play.zappyo.games'],
    });
    expect(directives(preview).get('frame-src')).toEqual(['https://*.play.zappyo.games']);
    // The panel itself still may not be framed by anyone.
    expect(directives(preview).get('frame-ancestors')).toEqual(["'none'"]);
  });

  it('upgrades insecure requests only on an HTTPS origin', () => {
    const policy = buildContentSecurityPolicy({ ...PRODUCTION, secureOrigin: false });
    expect(policy).not.toContain('upgrade-insecure-requests');
  });
});

describe('createNonce', () => {
  it('returns 128 random bits in base64, different every time', () => {
    const first = createNonce();
    expect(first).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(createNonce()).not.toBe(first);
  });
});

describe('staticSecurityHeaders', () => {
  it('sends noindex, nosniff, the referrer policy, framing refusal and its own agent cluster', () => {
    const byName = new Map(staticSecurityHeaders().map(({ key, value }) => [key, value]));
    expect(byName.get('X-Robots-Tag')).toBe('noindex, nofollow, noarchive');
    expect(byName.get('X-Content-Type-Options')).toBe('nosniff');
    expect(byName.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(byName.get('X-Frame-Options')).toBe('DENY');
    // Keeps the panel out of a process shared with the game hosts, the same site (decision 0016, 5.4).
    expect(byName.get('Origin-Agent-Cluster')).toBe('?1');
    expect(byName.get('Permissions-Policy')).toContain('geolocation=()');
    // Chromium dropped the Topics API: naming it is an error in the console.
    expect(byName.get('Permissions-Policy')).not.toContain('browsing-topics');
    expect(byName.has('Strict-Transport-Security')).toBe(false);
  });
});

describe('strictTransportSecurityFor', () => {
  it('gives HSTS for an HTTPS origin only', () => {
    expect(strictTransportSecurityFor('https://admin.zappyo.games')).toBe(
      'max-age=31536000; includeSubDomains',
    );
    expect(strictTransportSecurityFor('http://localhost:3001')).toBeNull();
  });
});

describe('isSecureOrigin', () => {
  it('is true for https only', () => {
    expect(isSecureOrigin('https://admin.zappyo.games')).toBe(true);
    expect(isSecureOrigin('http://localhost:3001')).toBe(false);
    expect(isSecureOrigin(undefined)).toBe(false);
  });
});
