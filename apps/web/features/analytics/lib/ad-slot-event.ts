/**
 * `ad_slot_rendered` from the outcome of an ad (P7-FE-04): our own count of a placement trying to show an
 * ad, never an ad impression (impressions come from the provider). Ad breaks inside games have no placement
 * and send nothing; nor does test mode, whose ads are not real.
 */
import type { AdOutcomeReport } from '@zappyo/ad-providers';

import type { BrowserEventProperties } from './analytics-client';

/** The event of one display slot's outcome, or `null` when none is sent. */
export function adSlotEventOf(
  report: AdOutcomeReport,
): BrowserEventProperties<'ad_slot_rendered'> | null {
  if (report.placementKey === null || report.testMode) {
    return null;
  }
  return { placementKey: report.placementKey, filled: report.outcome === 'filled' };
}
