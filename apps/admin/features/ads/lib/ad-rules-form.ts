import {
  INTERSTITIAL_MAX_PER_SESSION_LIMIT,
  INTERSTITIAL_MIN_GAP_SECONDS,
  type AdminAdsSettings,
  type SaveAdsSettingsBody,
} from '@zappyo/validation';
import { z } from 'zod';

/** The longest gap the API takes: one day. */
const MAX_GAP_SECONDS = 24 * 60 * 60;

/**
 * The ad rules form (P5-AD-06). The limits keep the safe minimums of the shared contract, with messages
 * that say what to do (kyp/adminpanel/ui-ux.md section 5).
 */
export const AdRulesFormSchema = z.object({
  testMode: z.boolean(),
  interstitialMinSeconds: z
    .number({ message: 'Enter a number of seconds.' })
    .int('Enter a whole number of seconds.')
    .min(
      INTERSTITIAL_MIN_GAP_SECONDS,
      `Leave at least ${String(INTERSTITIAL_MIN_GAP_SECONDS)} seconds between interstitials, so players are not shown one ad after another.`,
    )
    .max(MAX_GAP_SECONDS, 'Use at most 86,400 seconds (one day).'),
  interstitialMaxPerSession: z
    .number({ message: 'Enter a number of interstitials.' })
    .int('Enter a whole number of interstitials.')
    .min(1, 'Allow at least 1, or turn the ads in games off instead.')
    .max(
      INTERSTITIAL_MAX_PER_SESSION_LIMIT,
      `Allow at most ${String(INTERSTITIAL_MAX_PER_SESSION_LIMIT)} interstitials in one visit.`,
    ),
  preGameAdsEnabled: z.boolean(),
  midGameAdsEnabled: z.boolean(),
});

export type AdRulesValues = z.input<typeof AdRulesFormSchema>;

export function adRulesValuesOf(loaded: AdminAdsSettings): AdRulesValues {
  return {
    testMode: loaded.testMode,
    interstitialMinSeconds: loaded.interstitialMinSeconds,
    interstitialMaxPerSession: loaded.interstitialMaxPerSession,
    preGameAdsEnabled: loaded.preGameAdsEnabled,
    midGameAdsEnabled: loaded.midGameAdsEnabled,
  };
}

/** The body of `PUT /ads/settings`, with the version the form loaded. */
export function adRulesBodyOf(
  values: AdRulesValues,
  current: AdminAdsSettings,
): SaveAdsSettingsBody {
  return { ...values, updatedAt: current.updatedAt };
}

/** "3 minutes", "1 minute 30 seconds", "45 seconds": the gap in words under the field. */
export function gapText(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  const parts: string[] = [];
  if (minutes > 0) {
    parts.push(`${String(minutes)} ${minutes === 1 ? 'minute' : 'minutes'}`);
  }
  if (rest > 0 || minutes === 0) {
    parts.push(`${String(rest)} ${rest === 1 ? 'second' : 'seconds'}`);
  }
  return parts.join(' ');
}
