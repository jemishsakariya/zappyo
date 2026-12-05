import { SETTINGS_DEFAULTS } from '@zappyo/validation';

import { getPublicSettings } from '@/services/settings.service';

import type { Theme } from './theme-storage';

/**
 * The site's default theme from the settings. If the API cannot answer, the built-in default is used, so
 * the theme never stops a page from rendering; the page's own data shows the real error.
 */
export async function loadDefaultTheme(): Promise<Theme> {
  try {
    const settings = await getPublicSettings();
    return settings.defaultTheme;
  } catch {
    return SETTINGS_DEFAULTS.general.defaultTheme;
  }
}
