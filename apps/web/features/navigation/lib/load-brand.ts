import { SETTINGS_DEFAULTS, type PublicSettings } from '@zappyo/validation';

import { getPublicSettings } from '@/services/settings.service';

/** What the shell shows of the site's identity. Images are `null` when no file is uploaded. */
export type SiteBrand = {
  readonly siteName: string;
  readonly tagline: string;
  readonly logoUrl: string | null;
  readonly iconUrl: string | null;
};

export function brandFromSettings(settings: PublicSettings): SiteBrand {
  return {
    siteName: settings.siteName,
    tagline: settings.tagline,
    logoUrl: settings.branding.logoUrl,
    iconUrl: settings.branding.iconUrl,
  };
}

/**
 * The brand from the settings. If the API cannot answer, the built-in defaults are used, so the shell
 * never stops a page from rendering; the page's own data shows the real error.
 */
export async function loadBrand(): Promise<SiteBrand> {
  try {
    return brandFromSettings(await getPublicSettings());
  } catch {
    return {
      siteName: SETTINGS_DEFAULTS.general.siteName,
      tagline: SETTINGS_DEFAULTS.general.tagline,
      logoUrl: null,
      iconUrl: null,
    };
  }
}
