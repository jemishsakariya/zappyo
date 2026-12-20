import { DEFAULT_ACCENT, type Accent } from '@zappyo/validation';

import { getPublicSettings } from '@/services/settings.service';

/**
 * The site's accent colour from the settings (P8-FE-11). If the API cannot answer, the brand's purple is
 * used, so the accent never stops a page from rendering; the page's own data shows the real error.
 */
export async function loadSiteAccent(): Promise<Accent> {
  try {
    const settings = await getPublicSettings();
    return settings.accent;
  } catch {
    return DEFAULT_ACCENT;
  }
}

/**
 * The `data-accent` value for `<html>`: none for purple, whose colours are the tokens' defaults, and the
 * accent's name for the other four (`tokens.css`, ui-ux-design-system.md section 3.3).
 */
export function accentAttributeOf(accent: Accent): Accent | undefined {
  return accent === DEFAULT_ACCENT ? undefined : accent;
}
