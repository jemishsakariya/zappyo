// @vitest-environment node
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { MaintenanceState } from '@/lib/maintenance';
import { fetchGameIsolation } from '@/services/game-isolation.service';
import { fetchMaintenance } from '@/services/maintenance.service';
import { NO_CSP_SETTINGS } from '@/lib/external-frame-sources';
import { fetchCspSettings } from '@/services/trusted-domains.service';

/** The DSN the mocked config gives; a test sets it. */
const sentry = vi.hoisted(() => {
  const settings: { dsn: string | null } = { dsn: null };
  return settings;
});

/** The website's own address the mocked config gives; a test sets it. */
const site = vi.hoisted(() => {
  const settings: { webOrigin: string } = { webOrigin: 'https://zappyo.test' };
  return settings;
});

vi.mock('@/lib/config', () => ({
  getConfig: () => ({
    environment: 'production',
    webOrigin: site.webOrigin,
    monitoring: { dsn: sentry.dsn, environment: 'production', release: null },
    apiInternalUrl: 'http://api:4000',
    trustedDomainsMaxAgeMs: 300_000,
    mediaOrigin: 'https://media.zappyo.test',
    gameFrameSource: 'https://*.play.zappyo.test',
    storageUploadOrigin: 'https://upload.zappyo.test',
  }),
}));
vi.mock('@/services/maintenance.service', () => ({ fetchMaintenance: vi.fn() }));
vi.mock('@/services/trusted-domains.service', () => ({ fetchCspSettings: vi.fn() }));
vi.mock('@/services/game-isolation.service', () => ({ fetchGameIsolation: vi.fn() }));

const OFF: MaintenanceState = {
  isEnabled: false,
  message: '',
  retryAfterSeconds: 600,
  siteName: 'Zappyo',
};

/** A fresh proxy module each time: its settings caches live for the whole process. */
async function runProxy(path: string, headers: Record<string, string> = {}): Promise<Response> {
  vi.resetModules();
  const { proxy } = await import('./proxy');
  return proxy(new NextRequest(`https://zappyo.test${path}`, { headers }));
}

beforeEach(() => {
  sentry.dsn = null;
  site.webOrigin = 'https://zappyo.test';
  vi.mocked(fetchCspSettings).mockResolvedValue(NO_CSP_SETTINGS);
  vi.mocked(fetchMaintenance).mockResolvedValue(OFF);
  vi.mocked(fetchGameIsolation).mockReset();
  vi.mocked(fetchGameIsolation).mockResolvedValue(false);
});

describe('the enforced policy (P8-FE-07)', () => {
  it('enforces the policy and sends no report-only copy', async () => {
    const response = await runProxy('/');
    expect(response.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect(response.headers.get('content-security-policy-report-only')).toBeNull();
  });

  it('asks for HTTPS only when the website’s own address is HTTPS', async () => {
    const overHttps = (await runProxy('/')).headers.get('content-security-policy') ?? '';
    site.webOrigin = 'http://localhost:3100';
    const overHttp = (await runProxy('/')).headers.get('content-security-policy') ?? '';

    expect(overHttps).toContain('upgrade-insecure-requests');
    expect(overHttp).not.toContain('upgrade-insecure-requests');
    expect(overHttp).toContain('report-uri http://localhost:3100/api/v1/security/csp-reports');
  });
});

describe('the proxy’s policy reports and error tracker (P8-FE-07, P8-FE-08)', () => {
  const ENDPOINT = 'https://zappyo.test/api/v1/security/csp-reports';

  it('sends violation reports to the API, on pages and on the maintenance page', async () => {
    const page = await runProxy('/games/space-race');
    vi.mocked(fetchMaintenance).mockResolvedValue({ ...OFF, isEnabled: true });
    const maintenancePage = await runProxy('/');

    for (const response of [page, maintenancePage]) {
      const policy = response.headers.get('content-security-policy') ?? '';
      expect(policy).toContain(`report-uri ${ENDPOINT}`);
      expect(policy).toContain('report-to csp');
      expect(response.headers.get('reporting-endpoints')).toBe(`csp="${ENDPOINT}"`);
    }
  });

  it('allows the error tracker’s ingest host only while a DSN is set', async () => {
    const without = await runProxy('/');
    sentry.dsn = 'https://public@o1.ingest.sentry.io/9';
    const withDsn = await runProxy('/');

    expect(without.headers.get('content-security-policy')).not.toContain('sentry');
    expect(withDsn.headers.get('content-security-policy')).toMatch(
      /connect-src 'self' [^;]*https:\/\/o1\.ingest\.sentry\.io;/,
    );
  });
});

describe('the proxy in maintenance mode', () => {
  it('lets pages render, with their policy, while maintenance is off', async () => {
    const response = await runProxy('/games/space-race');
    expect(response.status).toBe(200);
    expect(response.headers.get('x-middleware-next')).toBe('1');
    expect(response.headers.get('content-security-policy')).toContain("'nonce-");
  });

  it('answers a visitor page with the maintenance page: 503, Retry-After and no-store', async () => {
    vi.mocked(fetchMaintenance).mockResolvedValue({
      ...OFF,
      isEnabled: true,
      message: 'Back at noon.',
      retryAfterSeconds: 900,
    });
    for (const path of ['/', '/games/space-race', '/robots.txt']) {
      const response = await runProxy(path);
      expect(response.status).toBe(503);
      expect(response.headers.get('retry-after')).toBe('900');
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8');
      expect(response.headers.get('x-middleware-next')).toBeNull();
      const policy = response.headers.get('content-security-policy') ?? '';
      const nonce = /'nonce-([^']+)'/.exec(policy)?.[1];
      const body = await response.text();
      expect(body).toContain('Back at noon.');
      expect(body).toContain(`<style nonce="${nonce ?? 'missing'}">`);
    }
  });

  it('keeps the health check and the cache refresh working', async () => {
    vi.mocked(fetchMaintenance).mockResolvedValue({ ...OFF, isEnabled: true });
    for (const path of ['/internal/health', '/internal/revalidate', '/brand/zappyo-logo.webp']) {
      const response = await runProxy(path);
      expect(response.status).toBe(200);
      expect(response.headers.get('x-middleware-next')).toBe('1');
    }
  });

  it('keeps the site open when the switch cannot be read', async () => {
    vi.mocked(fetchMaintenance).mockRejectedValue(new Error('API down'));
    expect((await runProxy('/')).status).toBe(200);
  });
});

describe('the proxy’s ad provider hosts (P5-FE-13)', () => {
  function policyOf(response: Response): string {
    return response.headers.get('content-security-policy') ?? '';
  }

  it('allows no ad host while no outside provider is switched on', async () => {
    const policy = policyOf(await runProxy('/'));
    expect(policy).not.toContain('googlesyndication');
    expect(policy).toContain(
      'frame-src https://*.play.zappyo.test https://challenges.cloudflare.com;',
    );
  });

  it('allows the AdSense hosts once the settings list AdSense', async () => {
    vi.mocked(fetchCspSettings).mockResolvedValue({
      trustedDomains: [],
      adSources: { providers: ['adsense_display'], consentTool: 'STUB' },
      googleAnalyticsMeasurementId: null,
    });
    const policy = policyOf(await runProxy('/'));
    expect(policy).toMatch(/script-src [^;]*https:\/\/pagead2\.googlesyndication\.com/);
    expect(policy).toMatch(/frame-src [^;]*https:\/\/googleads\.g\.doubleclick\.net/);
  });

  it('allows Google Analytics’ hosts only while a measurement id is set (P7-FE-06)', async () => {
    expect(policyOf(await runProxy('/'))).not.toMatch(/google-analytics|googletagmanager/);
    vi.mocked(fetchCspSettings).mockResolvedValue({
      ...NO_CSP_SETTINGS,
      googleAnalyticsMeasurementId: 'G-AB12CD34EF',
    });
    const policy = policyOf(await runProxy('/'));
    expect(policy).toMatch(/script-src [^;]*https:\/\/\*\.googletagmanager\.com/);
    expect(policy).toMatch(/connect-src [^;]*https:\/\/\*\.google-analytics\.com/);
    expect(policy).toMatch(/img-src [^;]*https:\/\/\*\.google-analytics\.com/);
    expect(policy).not.toMatch(/frame-src [^;]*google/);
  });
});

describe('the proxy’s form sources (decision 0028 section 8, FE-0034)', () => {
  function policyOf(response: Response): string {
    return response.headers.get('content-security-policy') ?? '';
  }

  // A link keeps the first page's policy (client navigation), so every page allows what the forms need.
  it.each(['/', '/blog', '/games/space-race', '/submit-game', '/contact-us'])(
    'lets %s load the bot check and upload to storage',
    async (path) => {
      const policy = policyOf(await runProxy(path));
      expect(policy).toMatch(/script-src [^;]*https:\/\/challenges\.cloudflare\.com/);
      expect(policy).toMatch(/frame-src [^;]*https:\/\/challenges\.cloudflare\.com/);
      expect(policy).toMatch(/connect-src 'self' https:\/\/upload\.zappyo\.test;/);
    },
  );
});

describe('the isolation headers of an isolated game page (P8-FE-12, FE-0035)', () => {
  /** What the proxy hands the page render (Next.js passes request headers on this way). */
  function pageIsolationOf(response: Response): string | null {
    return response.headers.get('x-middleware-request-x-zappyo-page-isolation');
  }

  it('makes the game page of an isolated game cross-origin isolated, and tells the page', async () => {
    vi.mocked(fetchGameIsolation).mockResolvedValue(true);
    const response = await runProxy('/games/threaded-racer');

    expect(fetchGameIsolation).toHaveBeenCalledWith('http://api:4000', 'threaded-racer');
    expect(response.headers.get('cross-origin-opener-policy')).toBe('same-origin');
    expect(response.headers.get('cross-origin-embedder-policy')).toBe('require-corp');
    expect(pageIsolationOf(response)).toBe('on');
    // The page keeps its policy.
    expect(response.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
  });

  it('leaves the page of a game without isolation unchanged', async () => {
    const response = await runProxy('/games/space-race');

    expect(fetchGameIsolation).toHaveBeenCalledWith('http://api:4000', 'space-race');
    expect(response.headers.get('cross-origin-opener-policy')).toBeNull();
    expect(response.headers.get('cross-origin-embedder-policy')).toBeNull();
    expect(pageIsolationOf(response)).toBeNull();
  });

  it.each(['/', '/games', '/category/racing', '/search', '/games/threaded-racer/extra', '/blog'])(
    'never asks about %s, which is not a game page, and sends no isolation header',
    async (path) => {
      vi.mocked(fetchGameIsolation).mockResolvedValue(true);
      const response = await runProxy(path);

      expect(fetchGameIsolation).not.toHaveBeenCalled();
      expect(response.headers.get('cross-origin-opener-policy')).toBeNull();
      expect(response.headers.get('cross-origin-embedder-policy')).toBeNull();
    },
  );

  it('drops a page isolation header the browser sent itself', async () => {
    const response = await runProxy('/games/space-race', { 'x-zappyo-page-isolation': 'on' });

    expect(pageIsolationOf(response)).toBeNull();
    expect(response.headers.get('x-middleware-override-headers')).not.toContain(
      'x-zappyo-page-isolation',
    );
  });

  it('sends no isolation header with the maintenance page', async () => {
    vi.mocked(fetchGameIsolation).mockResolvedValue(true);
    vi.mocked(fetchMaintenance).mockResolvedValue({ ...OFF, isEnabled: true });
    const response = await runProxy('/games/threaded-racer');

    expect(response.status).toBe(503);
    expect(response.headers.get('cross-origin-opener-policy')).toBeNull();
    expect(response.headers.get('cross-origin-embedder-policy')).toBeNull();
  });

  it('treats a game it cannot read as not isolated, and the page still renders', async () => {
    vi.mocked(fetchGameIsolation).mockRejectedValue(new Error('API down'));
    const response = await runProxy('/games/threaded-racer');

    expect(response.status).toBe(200);
    expect(response.headers.get('cross-origin-embedder-policy')).toBeNull();
  });
});
