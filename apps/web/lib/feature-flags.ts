import type { PublicSettings } from '@zappyo/validation';

import { getPublicSettings } from '@/services/settings.service';

import { logServerWarning } from './server-log';

/*
 * The features an admin can switch off (decision 0030 section 7; P7-FE-04): votes (`ratings`), the
 * favorite heart (`favorites`) and "Report a problem" (`gameReports`). A switched-off feature's control is
 * not drawn; its API routes answer `403 FEATURE_DISABLED` anyway.
 */

/** The feature flags of the public settings. */
export type FeatureFlags = PublicSettings['features'];

/** Every feature on: the flags' own default. */
export const ALL_FEATURES_ON: FeatureFlags = { ratings: true, favorites: true, gameReports: true };

/** The flags for this request; every feature on when the settings cannot be read (the flags' default). */
export async function loadFeatureFlags(): Promise<FeatureFlags> {
  try {
    return (await getPublicSettings()).features;
  } catch (error) {
    logServerWarning('Could not read the settings; every feature is shown', {
      error: String(error),
    });
    return ALL_FEATURES_ON;
  }
}
