import { describe, expect, it } from 'vitest';

import { adCspSources } from '@zappyo/ad-providers';

import {
  buildContentSecurityPolicy,
  type ContentSecurityPolicyOptions,
  createNonce,
  cspReportEndpointOf,
  reportingEndpointsHeaderOf,
  NO_REFERRER_PATHS,
  STATIC_SECURITY_HEADERS,
  staticHeaderRules,
} from './security-headers';

const OPTIONS: ContentSecurityPolicyOptions = {
  nonce: 'abc123==',
  development: false,
  imageSources: ['https://media.zappyo.games'],
  frameSources: [],
  reportOnly: false,
  servedOverHttps: true,
};

/** The policy as a map from directive name to its sources. */
function directives(policy: string): Map<string, string[]> {
  return new Map(
    policy.split('; ').map((directive) => {
      const [name = '', ...sources] = directive.split(' ');
      return [name, sources];
    }),
  );
}

describe('the policy’s reports and the error tracker (P8-FE-07, P8-FE-08)', () => {
  it('sends reports to the API through the website’s own /api path', () => {
    const endpoint = cspReportEndpointOf('https://zappyo.games');

    expect(endpoint).toBe('https://zappyo.games/api/v1/security/csp-reports');
    expect(reportingEndpointsHeaderOf(endpoint)).toBe(
      'csp="https://zappyo.games/api/v1/security/csp-reports"',
    );
  });

  it('adds report-uri and report-to only with an endpoint', () => {
    const endpoint = cspReportEndpointOf('https://zappyo.games');
    const withReports = directives(
      buildContentSecurityPolicy({ ...OPTIONS, reportOnly: true, reportEndpoint: endpoint }),
    );

    expect(withReports.get('report-uri')).toEqual([endpoint]);
    expect(withReports.get('report-to')).toEqual(['csp']);
    expect(directives(buildContentSecurityPolicy(OPTIONS)).has('report-uri')).toBe(false);
  });

  it('allows the error tracker’s ingest host in connect-src only when given', () => {
    const withMonitoring = directives(
      buildContentSecurityPolicy({
        ...OPTIONS,
        monitoringSources: ['https://o1.ingest.sentry.io'],
      }),
    );

    expect(withMonitoring.get('connect-src')).toEqual(["'self'", 'https://o1.ingest.sentry.io']);
    expect(directives(buildContentSecurityPolicy(OPTIONS)).get('connect-src')).toEqual(["'self'"]);
  });
});

describe('buildContentSecurityPolicy', () => {
  it('builds the documented production policy', () => {
    expect(buildContentSecurityPolicy(OPTIONS)).toBe(
      [
        "default-src 'self'",
        "script-src 'self' 'nonce-abc123=='",
        "style-src 'self' 'nonce-abc123=='",
        "style-src-attr 'unsafe-inline'",
        "img-src 'self' data: https://media.zappyo.games",
        "font-src 'self'",
        "connect-src 'self'",
        "frame-src 'none'",
        "frame-ancestors 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "object-src 'none'",
        'upgrade-insecure-requests',
      ].join('; '),
    );
  });

  it('leaves out upgrade-insecure-requests on a site served over plain HTTP (local runs, P8-FE-07)', () => {
    const policy = buildContentSecurityPolicy({ ...OPTIONS, servedOverHttps: false });
    expect(policy).toBe(
      buildContentSecurityPolicy(OPTIONS).replace('; upgrade-insecure-requests', ''),
    );
  });

  it('leaves out upgrade-insecure-requests while the policy only reports', () => {
    const policy = buildContentSecurityPolicy({ ...OPTIONS, reportOnly: true });
    expect(policy).not.toContain('upgrade-insecure-requests');
    expect(policy).toBe(
      buildContentSecurityPolicy(OPTIONS).replace('; upgrade-insecure-requests', ''),
    );
  });

  it('never allows inline or eval scripts in production', () => {
    const scriptSources = directives(buildContentSecurityPolicy(OPTIONS)).get('script-src');
    expect(scriptSources).not.toContain("'unsafe-inline'");
    expect(scriptSources).not.toContain("'unsafe-eval'");
    expect(scriptSources).not.toContain("'strict-dynamic'");
  });

  it("relaxes scripts with 'unsafe-eval' and styles with 'unsafe-inline' in development only", () => {
    const policy = directives(buildContentSecurityPolicy({ ...OPTIONS, development: true }));
    expect(policy.get('script-src')).toEqual(["'self'", "'nonce-abc123=='", "'unsafe-eval'"]);
    expect(policy.get('style-src')).toEqual(["'self'", "'unsafe-inline'"]);
  });

  it('frames only the given origins', () => {
    const policy = directives(
      buildContentSecurityPolicy({
        ...OPTIONS,
        frameSources: ['https://*.play.zappyo.games', 'https://games.example.com'],
      }),
    );
    expect(policy.get('frame-src')).toEqual([
      'https://*.play.zappyo.games',
      'https://games.example.com',
    ]);
    expect(policy.get('frame-ancestors')).toEqual(["'none'"]);
  });

  it('adds the hosts of the switched-on ad providers, and only those (P5-FE-13)', () => {
    const none = buildContentSecurityPolicy({
      ...OPTIONS,
      adSources: adCspSources({ providers: ['internal_promo'], consentTool: 'STUB' }),
    });
    expect(none).toBe(buildContentSecurityPolicy(OPTIONS));

    const adsense = directives(
      buildContentSecurityPolicy({
        ...OPTIONS,
        adSources: adCspSources({ providers: ['adsense_display'], consentTool: 'NONE' }),
      }),
    );
    expect(adsense.get('script-src')).toContain('https://pagead2.googlesyndication.com');
    expect(adsense.get('script-src')).not.toContain("'strict-dynamic'");
    expect(adsense.get('frame-src')).toContain('https://googleads.g.doubleclick.net');
    expect(adsense.get('frame-src')).not.toContain("'none'");
    expect(adsense.get('connect-src')?.[0]).toBe("'self'");
    expect(adsense.get('img-src')).toContain('https://media.zappyo.games');
  });
});

describe('buildContentSecurityPolicy with Cookiebot (P8-FE-13)', () => {
  it('names Cookiebot’s hosts only while it is the chosen tool, and keeps styles nonce-only', () => {
    const withCookiebot = directives(
      buildContentSecurityPolicy({
        ...OPTIONS,
        adSources: adCspSources({ providers: [], consentTool: 'COOKIEBOT' }),
      }),
    );
    expect(withCookiebot.get('script-src')).toEqual([
      "'self'",
      "'nonce-abc123=='",
      'https://consent.cookiebot.com',
      'https://consentcdn.cookiebot.com',
    ]);
    expect(withCookiebot.get('frame-src')).toEqual(['https://consentcdn.cookiebot.com']);
    expect(withCookiebot.get('connect-src')).toEqual([
      "'self'",
      'https://consent.cookiebot.com',
      'https://consentcdn.cookiebot.com',
    ]);
    expect(withCookiebot.get('img-src')).toContain('https://imgsct.cookiebot.com');
    // Cookiebot puts the nonce of its own script on the styles it adds: no 'unsafe-inline' for them.
    expect(withCookiebot.get('style-src')).toEqual(["'self'", "'nonce-abc123=='"]);

    for (const tool of ['NONE', 'STUB'] as const) {
      const policy = buildContentSecurityPolicy({
        ...OPTIONS,
        adSources: adCspSources({ providers: [], consentTool: tool }),
      });
      expect(policy).not.toContain('cookiebot');
    }
  });
});

describe('buildContentSecurityPolicy with page sources (decision 0028 section 8)', () => {
  const PAGE = {
    scriptSources: ['https://challenges.cloudflare.com'],
    frameSources: ['https://challenges.cloudflare.com'],
    connectSources: ['https://upload.zappyo.games'],
  };

  it('adds a page’s own sources after the ad sources', () => {
    const policy = directives(
      buildContentSecurityPolicy({
        ...OPTIONS,
        adSources: adCspSources({ providers: ['adsense_display'], consentTool: 'NONE' }),
        pageSources: PAGE,
      }),
    );
    expect(policy.get('script-src')?.at(-1)).toBe('https://challenges.cloudflare.com');
    expect(policy.get('script-src')).toContain('https://pagead2.googlesyndication.com');
    expect(policy.get('frame-src')?.at(-1)).toBe('https://challenges.cloudflare.com');
    expect(policy.get('connect-src')?.at(-1)).toBe('https://upload.zappyo.games');
  });

  it('replaces the empty frame list instead of keeping ’none’', () => {
    const policy = directives(buildContentSecurityPolicy({ ...OPTIONS, pageSources: PAGE }));
    expect(policy.get('frame-src')).toEqual(['https://challenges.cloudflare.com']);
  });

  it('adds nothing without page sources', () => {
    expect(
      buildContentSecurityPolicy({
        ...OPTIONS,
        pageSources: { scriptSources: [], frameSources: [], connectSources: [] },
      }),
    ).toBe(buildContentSecurityPolicy(OPTIONS));
  });
});

describe('createNonce', () => {
  it('returns 128 random bits in base64, different every time', () => {
    const first = createNonce();
    expect(first).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(createNonce()).not.toBe(first);
  });
});

describe('STATIC_SECURITY_HEADERS', () => {
  const byName = new Map(STATIC_SECURITY_HEADERS.map(({ key, value }) => [key, value]));

  it('sends nosniff, the referrer policy, framing refusal and origin isolation', () => {
    expect(byName.get('X-Content-Type-Options')).toBe('nosniff');
    expect(byName.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(byName.get('X-Frame-Options')).toBe('DENY');
    expect(byName.get('Origin-Agent-Cluster')).toBe('?1');
  });

  it('turns off unused features but leaves those a game iframe may be granted', () => {
    const permissions = byName.get('Permissions-Policy') ?? '';
    expect(permissions).toContain('geolocation=()');
    expect(permissions).toContain('payment=()');
    expect(permissions).toContain('usb=()');
    for (const gameFeature of ['fullscreen', 'gamepad', 'autoplay', 'camera', 'microphone']) {
      expect(permissions).not.toContain(gameFeature);
    }
  });

  it('names no feature current browsers reject (each one is an error in the console)', () => {
    expect(byName.get('Permissions-Policy')).not.toContain('browsing-topics');
  });
});

describe('staticHeaderRules', () => {
  it('sends the static headers everywhere, then no referrer on the token pages (decision 0028 section 8)', () => {
    const rules = staticHeaderRules();
    expect(rules[0]).toEqual({ source: '/:path*', headers: [...STATIC_SECURITY_HEADERS] });
    expect(rules.slice(1)).toEqual(
      ['/submit-game/verify', '/submit-game/status'].map((source) => ({
        source,
        headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
      })),
    );
    expect(NO_REFERRER_PATHS).toHaveLength(2);
  });
});
