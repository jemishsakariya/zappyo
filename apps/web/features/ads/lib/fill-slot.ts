/*
 * Fills one decided slot through the page's registry (P5-FE-04): load the provider once, then ask it for
 * the box's ad. Every failure is an outcome, never a throw: the slot collapses on anything but `filled`.
 */
import type { AdLoadResult, ConsentState, DisplayOutcome } from '@zappyo/ad-providers';

import type { AdServices } from '../components/ad-services';
import type { AdSlotFill } from './ad-slot-decision';
import { needsConsent } from './ad-slot-decision';
import { displaySlotRequestOf } from './display-slot-request';

/** What a provider that tracks nothing is given: ads allowed, never personalised. */
export const UNTRACKED_CONSENT: ConsentState = {
  adsAllowed: true,
  personalisedAdsAllowed: false,
  analyticsAllowed: false,
};

/** The consent the provider's request carries: the visitor's, or `UNTRACKED_CONSENT` for our own ads. */
export function requestConsentOf(
  fill: Pick<AdSlotFill, 'provider'>,
  consent: ConsentState,
): ConsentState {
  return needsConsent(fill.provider) ? consent : UNTRACKED_CONSENT;
}

/** How the fill ended: the provider's display outcome, or why the provider could not be loaded. */
export type SlotOutcome = DisplayOutcome | Exclude<AdLoadResult['outcome'], 'loaded'>;

export async function fillSlot(
  services: AdServices,
  box: HTMLElement,
  fill: AdSlotFill,
  consent: ConsentState,
): Promise<SlotOutcome> {
  if (!consent.adsAllowed) {
    return 'no_consent';
  }
  const loaded = await services.load(fill.provider, consent);
  if (loaded.outcome !== 'loaded') {
    return loaded.outcome;
  }
  const bounds = box.getBoundingClientRect();
  const result = await services.registry.fillDisplay(
    fill.provider,
    box,
    displaySlotRequestOf(fill, {
      width: Math.round(bounds.width),
      height: Math.round(bounds.height),
      consent,
      now: new Date(),
    }),
  );
  return result.outcome;
}
