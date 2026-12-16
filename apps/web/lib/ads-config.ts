import 'server-only';

import { cache } from 'react';

import { ADS_OFF_CONFIG, type PublicAdsConfig } from '@zappyo/validation';

import { logServerWarning } from '@/lib/server-log';
import { getAdsConfig } from '@/services/ads.service';

/**
 * The site's ad configuration for this request, read once however many slots ask. When it cannot be read
 * the page shows no ad at all (`ADS_OFF_CONFIG`): ads never stop a page (ads-and-consent.md section 1).
 */
export const loadAdsConfig = cache(async (): Promise<PublicAdsConfig> => {
  try {
    return await getAdsConfig();
  } catch (error) {
    logServerWarning('Ads: the configuration could not be read, so no ad is shown', {
      error: String(error),
    });
    return ADS_OFF_CONFIG;
  }
});
