import {
  SETTINGS_DEFAULTS,
  type PublicSeo,
  type PublicSeoSettings,
  type PublicSettings,
  type StaticSeoRouteKey,
} from '@zappyo/validation';

import { getConfig } from '@/lib/config';
import { logServerWarning } from '@/lib/server-log';
import { getNavigation, type Menus } from '@/services/navigation.service';
import { getSeoSettings } from '@/services/seo.service';
import { getPublicSettings } from '@/services/settings.service';

import type { SiteFacts } from '../json-ld/site-json-ld';

import type { SiteSeo } from './page-metadata';
import { siteSeoOf, type SiteMetadataInput } from './site-metadata';

/** What the metadata builders read once per request: the site facts and the fixed pages' values. */
export interface LoadedSiteSeo {
  readonly site: SiteSeo;
  /** What the site-wide `Organization` and `WebSite` structured data say. */
  readonly siteFacts: SiteFacts;
  readonly siteMetadata: SiteMetadataInput;
  readonly tagline: string;
  readonly staticRoutes: Partial<Record<StaticSeoRouteKey, PublicSeo>>;
}

async function orFallback<T>(read: () => Promise<T>, fallback: T, what: string): Promise<T> {
  try {
    return await read();
  } catch (error) {
    logServerWarning(`Metadata: ${what} not read, defaults used`, { error: String(error) });
    return fallback;
  }
}

/** The square logo search engines show for the site when no icon is uploaded: the largest app icon. */
const BUILT_IN_LOGO_PATH = '/icon-512.png';

/**
 * The site's profiles on other sites, for `Organization.sameAs`: the social menu's https addresses (a path
 * on this site is not a profile).
 */
export function socialProfilesFrom(menus: Pick<Menus, 'social'> | null): string[] {
  return (menus?.social ?? [])
    .map((link) => link.href)
    .filter((href) => href.startsWith('https://'));
}

/** The settings the metadata reads. */
type BrandSettings = Pick<PublicSettings, 'siteName' | 'tagline' | 'branding'>;

const DEFAULT_BRAND: BrandSettings = {
  siteName: SETTINGS_DEFAULTS.general.siteName,
  tagline: SETTINGS_DEFAULTS.general.tagline,
  branding: { logoUrl: null, iconUrl: null, faviconUrl: null },
};

/**
 * The site settings, the SEO settings and the social menu, each from the tagged cache (`settings`, `seo`
 * and `navigation`). If the API
 * cannot answer, the built-in defaults are used, so metadata never stops a page: the page's own data shows
 * the real error.
 */
export async function loadSiteSeo(): Promise<LoadedSiteSeo> {
  const [settings, seo, menus] = await Promise.all([
    orFallback<BrandSettings>(getPublicSettings, DEFAULT_BRAND, 'site settings'),
    // `null`: the website's own address, no codes, no default image, no fixed-page values.
    orFallback<PublicSeoSettings | null>(getSeoSettings, null, 'SEO settings'),
    // `null`: no social profiles.
    orFallback<Menus | null>(getNavigation, null, 'navigation menus'),
  ]);
  const origin = (seo?.canonicalOrigin ?? getConfig().webOrigin).replace(/\/+$/, '');
  return {
    site: siteSeoOf({
      siteName: settings.siteName,
      origin,
      defaultSocialImageUrl: seo?.defaultSocialImageUrl ?? null,
    }),
    siteMetadata: {
      siteName: settings.siteName,
      origin,
      googleSiteVerification: seo?.googleSiteVerification ?? '',
      bingSiteVerification: seo?.bingSiteVerification ?? '',
      faviconUrl: settings.branding.faviconUrl,
    },
    siteFacts: {
      siteName: settings.siteName,
      origin,
      logoUrl: settings.branding.iconUrl ?? `${origin}${BUILT_IN_LOGO_PATH}`,
      sameAs: socialProfilesFrom(menus),
    },
    tagline: settings.tagline,
    staticRoutes: seo?.staticRoutes ?? {},
  };
}
