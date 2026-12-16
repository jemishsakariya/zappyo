import { afterEach, describe, expect, it, vi } from 'vitest';

import type { PublicSeo, PublicSeoSettings } from '@zappyo/validation';

import { getSeoSettings } from '@/services/seo.service';
import { getPublicSettings } from '@/services/settings.service';

import { loadSiteSeo } from './load-site-seo';
import { staticRouteMetadata, unindexedPageMetadata } from './route-metadata';

vi.mock('@/services/seo.service', () => ({ getSeoSettings: vi.fn() }));
vi.mock('@/services/settings.service', () => ({ getPublicSettings: vi.fn() }));
vi.mock('@/lib/server-log', () => ({ logServerWarning: vi.fn() }));
vi.mock('@/lib/config', () => ({
  getConfig: () => ({ allowIndexing: true, webOrigin: 'http://localhost:3000' }),
}));

const SETTINGS = {
  siteName: 'Zappyo',
  tagline: 'Free games',
  defaultTheme: 'dark' as const,
  branding: { logoUrl: null, iconUrl: null, faviconUrl: null },
  maintenance: { isEnabled: false, message: '', retryAfterSeconds: 600 },
  trustedExternalDomains: [],
  registrationOpen: false,
};

const HOME: PublicSeo = {
  title: 'Zappyo: Free games',
  description: 'Play.',
  canonicalPath: '/',
  isIndexable: true,
  ogTitle: 'Zappyo',
  ogDescription: 'Play.',
  ogImageUrl: null,
  disabledStructuredData: [],
};

const SEO_SETTINGS: PublicSeoSettings = {
  canonicalOrigin: 'https://zappyo.games',
  googleSiteVerification: 'g-code',
  bingSiteVerification: '',
  defaultSocialImageUrl: null,
  staticRoutes: {
    home: HOME,
    games: { ...HOME, title: 'All Games | Zappyo', canonicalPath: '/games' },
    'new-games': HOME,
    'popular-games': HOME,
    'trending-games': HOME,
    faq: HOME,
    blog: HOME,
  },
};

afterEach(() => {
  vi.resetAllMocks();
});

describe('loadSiteSeo', () => {
  it('reads the canonical origin and codes from the SEO settings', async () => {
    vi.mocked(getPublicSettings).mockResolvedValue(SETTINGS);
    vi.mocked(getSeoSettings).mockResolvedValue(SEO_SETTINGS);
    const loaded = await loadSiteSeo();
    expect(loaded.site.origin).toBe('https://zappyo.games');
    expect(loaded.siteMetadata.googleSiteVerification).toBe('g-code');
    expect(loaded.staticRoutes.home).toEqual(HOME);
  });

  it('uses the website’s own address and the built-in defaults when the API cannot answer', async () => {
    vi.mocked(getPublicSettings).mockRejectedValue(new Error('down'));
    vi.mocked(getSeoSettings).mockRejectedValue(new Error('down'));
    const loaded = await loadSiteSeo();
    expect(loaded.site.origin).toBe('http://localhost:3000');
    expect(loaded.site.siteName).toBe('Zappyo');
    expect(loaded.staticRoutes).toEqual({});
  });
});

describe('the route helpers', () => {
  it('give a fixed page the SEO settings’ values, else its fallback', async () => {
    vi.mocked(getPublicSettings).mockResolvedValue(SETTINGS);
    vi.mocked(getSeoSettings).mockResolvedValue(SEO_SETTINGS);
    const games = await staticRouteMetadata(
      'games',
      () => ({ title: 'Fallback', description: 'Fallback', path: '/games' }),
      2,
    );
    expect(games.title).toEqual({ absolute: 'All Games | Zappyo — Page 2' });
    expect(games.alternates?.canonical).toBe('https://zappyo.games/games?page=2');

    vi.mocked(getSeoSettings).mockRejectedValue(new Error('down'));
    const fallback = await staticRouteMetadata('games', ({ site }) => ({
      title: `All Games | ${site.siteName}`,
      description: 'Every game.',
      path: '/games',
    }));
    expect(fallback.title).toEqual({ absolute: 'All Games | Zappyo' });
  });

  it('keep personal pages and search out of the index', async () => {
    vi.mocked(getPublicSettings).mockResolvedValue(SETTINGS);
    vi.mocked(getSeoSettings).mockResolvedValue(SEO_SETTINGS);
    const login = await unindexedPageMetadata({
      title: 'Log in',
      description: 'Log in.',
      path: '/login',
      follow: false,
    });
    expect(login.title).toEqual({ absolute: 'Log in | Zappyo' });
    expect(login.robots).toEqual({ index: false, follow: false });
    expect(login.alternates?.canonical).toBe('https://zappyo.games/login');

    const search = await unindexedPageMetadata({
      title: 'Search',
      description: 'Search.',
      path: null,
      follow: true,
    });
    expect(search.robots).toEqual({ index: false, follow: true });
    expect(search.alternates).toBeUndefined();
  });
});
