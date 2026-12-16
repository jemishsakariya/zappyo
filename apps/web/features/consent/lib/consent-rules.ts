/*
 * What the admin's consent settings do to the visitor's consent (ads-and-consent.md section 6; the
 * `consent` group of the public ad configuration).
 *
 * - Consent not required: everything is allowed (the tool, if any, still offers "Cookie settings").
 * - Required, and the visitor has not answered, or the tool failed or none is chosen yet (`NONE`):
 *   nothing is allowed. Slots wait, then collapse; internal promos (no tracking) still show.
 * - Required, and the visitor refused ads: `withoutConsent` decides. `NON_PERSONALISED` allows
 *   non-personalised provider ads; `NO_PROVIDER_ADS` allows none. Analytics stay off.
 * - Required, and the visitor answered: exactly what the signals allow.
 */
import { FULL_CONSENT, NO_CONSENT, type ConsentState } from '@zappyo/ad-providers';
import type { PublicAdsConfig } from '@zappyo/validation';

import { consentStateFromSignals, type ConsentToolReading } from './consent-signals';

/** The consent settings of the public ad configuration. */
export type ConsentSettings = PublicAdsConfig['consent'];

/** What provider ads may do after the visitor refused them, by the admin's choice. */
function refusedState(settings: ConsentSettings, given: ConsentState): ConsentState {
  if (settings.withoutConsent === 'NON_PERSONALISED') {
    return { ...given, adsAllowed: true, personalisedAdsAllowed: false };
  }
  return { ...given, adsAllowed: false, personalisedAdsAllowed: false };
}

/** The consent every ad and analytics part reads, from the settings and the tool's reading. */
export function effectiveConsent(
  settings: ConsentSettings,
  reading: ConsentToolReading,
): ConsentState {
  if (!settings.requireConsent) {
    return FULL_CONSENT;
  }
  if (settings.tool === 'NONE' || reading.status !== 'answered') {
    return NO_CONSENT;
  }
  const given = consentStateFromSignals(reading.signals);
  return given.adsAllowed ? given : refusedState(settings, given);
}
