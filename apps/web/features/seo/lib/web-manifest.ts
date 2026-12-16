import type { MetadataRoute } from 'next';

import { BRAND_COLORS } from '@zappyo/ui';

import { BUILT_IN_ICONS } from './site-metadata';

/** The brand purple, the colour of the browser's bar on phones. */
export const THEME_COLOR = BRAND_COLORS.purple;

/**
 * The web manifest (`/manifest.webmanifest`): the site's name and the 192 and 512 app icons. The site is a
 * website, not an installable app, so it opens in the browser.
 */
export function buildWebManifest(siteName: string, tagline: string): MetadataRoute.Manifest {
  return {
    name: siteName,
    short_name: siteName,
    description: tagline,
    start_url: '/',
    display: 'browser',
    background_color: THEME_COLOR,
    theme_color: THEME_COLOR,
    icons: BUILT_IN_ICONS.icon
      .filter((icon) => icon.url.startsWith('/icon-'))
      .map((icon) => ({ src: icon.url, sizes: icon.sizes, type: 'image/png' })),
  };
}
