import { afterEach, describe, expect, it, vi } from 'vitest';

import type { PublicSeo, PublicSeoSettings } from '@zappyo/validation';

import { getNavigation } from '@/services/navigation.service';
import { getSeoSettings } from '@/services/seo.service';
import { getPublicSettings } from '@/services/settings.service';

import { loadSiteSeo, socialProfilesFrom } from './load-site-seo';
import { staticRouteMetadata, unindexedPageMetadata } from './route-metadata';

vi.mock('@/services/navigation.service', () => ({ getNavigation: vi.fn() }));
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
  accent: 'purple' as const,
  branding: { logoUrl: null, iconUrl: null, faviconUrl: null },
  maintenance: { isEnabled: false, message: '', retryAfterSeconds: 600 },
  trustedExternalDomains: [],
  registrationOpen: false,
  submissionsOpen: false,
  adSources: { providers: [], consentTool: 'NONE' as const },
  analyticsCollecting: false,
  googleAnalyticsMeasurementId: null,
  features: { ratings: true, favorites: true, gameReports: true },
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
    'contact-us': HOME,
    'submit-game': HOME,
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
    vi.mocked(getNavigation).mockRejectedValue(new Error('down'));
    const loaded = await loadSiteSeo();
    expect(loaded.site.origin).toBe('http://localhost:3000');
    expect(loaded.site.siteName).toBe('Zappyo');
    expect(loaded.staticRoutes).toEqual({});
    expect(loaded.siteFacts.sameAs).toEqual([]);
  });

  it('lists the social menu’s addresses as the organisation’s profiles', async () => {
    vi.mocked(getPublicSettings).mockResolvedValue(SETTINGS);
    vi.mocked(getSeoSettings).mockResolvedValue(SEO_SETTINGS);
    vi.mocked(getNavigation).mockResolvedValue({
      header: [],
      main: [],
      footer: [],
      social: [
        { label: 'YouTube', href: 'https://youtube.test/@zappyo', icon: null, opensNewTab: true },
      ],
    });
    expect((await loadSiteSeo()).siteFacts.sameAs).toEqual(['https://youtube.test/@zappyo']);
  });
});

describe('socialProfilesFrom', () => {
  it('keeps only https addresses, in order, and none without menus', () => {
    const link = { icon: null, opensNewTab: false };
    expect(
      socialProfilesFrom({
        social: [
          { ...link, label: 'X', href: 'https://x.test/zappyo' },
          { ...link, label: 'About', href: '/about-us' },
          { ...link, label: 'Discord', href: 'https://discord.test/zappyo' },
        ],
      }),
    ).toEqual(['https://x.test/zappyo', 'https://discord.test/zappyo']);
    expect(socialProfilesFrom(null)).toEqual([]);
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
