/*
 * The one outcome callback of every slot and ad break (P5-FE-04): the registry calls it once per fill or
 * break. A display slot's outcome becomes our own `ad_slot_rendered` count (P7-FE-04), sent from here and
 * nowhere else; ad breaks inside games and test mode send nothing (`adSlotEventOf`).
 */
import type { AdOutcomeReport } from '@zappyo/ad-providers';

import { adSlotEventOf, trackEvent } from '@/features/analytics';

/** Receives each outcome and records a display slot's as `ad_slot_rendered`. */
export function reportAdOutcome(report: AdOutcomeReport): void {
  const event = adSlotEventOf(report);
  if (event !== null) {
    trackEvent('ad_slot_rendered', event);
  }
}
