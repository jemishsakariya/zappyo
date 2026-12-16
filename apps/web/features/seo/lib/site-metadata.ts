import type { Metadata } from 'next';

import { robotsFor } from '@/lib/robots';

import { DEFAULT_SOCIAL_IMAGE, type SiteSeo, type SocialImage } from './page-metadata';

/** The `og:locale` of the site. The site launches in English (seo.md section 11). */
export const SITE_LOCALE = 'en_US';

/** Everything the root layout needs to build the site-wide metadata. */
export interface SiteMetadataInput {
  readonly siteName: string;
  /** The canonical origin (no trailing slash). */
  readonly origin: string;
  readonly googleSiteVerification: string;
  readonly bingSiteVerification: string;
  /** A favicon uploaded in the settings, or `null` for the built-in icons. */
  readonly faviconUrl: string | null;
}

/** The built-in icons in `public/`, made from the owner's icon (ui-ux-design-system.md, "Logo"). */
export const BUILT_IN_ICONS = {
  icon: [
    { url: '/favicon.ico', sizes: '16x16 32x32 48x48' },
    { url: '/icon.png', type: 'image/png', sizes: '32x32' },
    { url: '/icon-192.png', type: 'image/png', sizes: '192x192' },
    { url: '/icon-512.png', type: 'image/png', sizes: '512x512' },
  ],
  apple: [{ url: '/apple-icon.png', sizes: '180x180' }],
} as const;

/** The site's address for the web manifest. */
export const MANIFEST_PATH = '/manifest.webmanifest';

/** The site facts every page's builder needs, from the settings. */
export function siteSeoOf(
  input: Pick<SiteMetadataInput, 'siteName' | 'origin'> & {
    readonly defaultSocialImageUrl: string | null;
  },
): SiteSeo {
  const defaultSocialImage: SocialImage =
    input.defaultSocialImageUrl === null
      ? DEFAULT_SOCIAL_IMAGE
      : { url: input.defaultSocialImageUrl };
  return {
    siteName: input.siteName,
    origin: input.origin,
    defaultSocialImage,
    locale: SITE_LOCALE,
  };
}

/**
 * The site-wide metadata of the root layout: the base address for relative URLs, the title template for
 * pages that set a plain title (error pages), the verification codes, the icons (an uploaded favicon wins
 * over the built-in ones), the web manifest, and the default robots rule. Each page replaces the title,
 * description, canonical and sharing tags through `buildPageMetadata`.
 */
export function buildSiteMetadata(input: SiteMetadataInput): Metadata {
  const other: Record<string, string> =
    input.bingSiteVerification === '' ? {} : { 'msvalidate.01': input.bingSiteVerification };
  return {
    metadataBase: new URL(input.origin),
    title: { default: input.siteName, template: `%s | ${input.siteName}` },
    applicationName: input.siteName,
    robots: robotsFor({ index: true, follow: true }),
    verification: {
      ...(input.googleSiteVerification === '' ? {} : { google: input.googleSiteVerification }),
      ...(Object.keys(other).length === 0 ? {} : { other }),
    },
    icons:
      input.faviconUrl === null
        ? {
            icon: BUILT_IN_ICONS.icon.map((icon) => ({ ...icon })),
            apple: BUILT_IN_ICONS.apple.map((icon) => ({ ...icon })),
          }
        : { icon: [{ url: input.faviconUrl }], apple: [{ url: input.faviconUrl }] },
    manifest: MANIFEST_PATH,
    openGraph: { siteName: input.siteName, locale: SITE_LOCALE, type: 'website' },
    twitter: { card: 'summary_large_image' },
  };
}
