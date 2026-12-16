import type { LoadedSiteSeo } from '@/features/seo';

/**
 * The site facts the metadata builders read, for page tests:
 * `vi.mock('@/features/seo/lib/load-site-seo', () => import('@/test/fixtures/site-seo'))`.
 * No SEO settings values for the fixed pages, so each page shows its own fallback.
 */
export const SITE_SEO: LoadedSiteSeo = {
  site: {
    siteName: 'Zappyo',
    origin: 'https://zappyo.test',
    defaultSocialImage: { url: '/social-default.png', width: 1200, height: 630 },
    locale: 'en_US',
  },
  siteFacts: {
    siteName: 'Zappyo',
    origin: 'https://zappyo.test',
    logoUrl: 'https://zappyo.test/icon-512.png',
    sameAs: [],
  },
  siteMetadata: {
    siteName: 'Zappyo',
    origin: 'https://zappyo.test',
    googleSiteVerification: '',
    bingSiteVerification: '',
    faviconUrl: null,
  },
  tagline: 'Free games in your browser',
  staticRoutes: {},
};

export function loadSiteSeo(): Promise<LoadedSiteSeo> {
  return Promise.resolve(SITE_SEO);
}
