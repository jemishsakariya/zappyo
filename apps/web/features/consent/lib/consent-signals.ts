/*
 * The consent tool's answer, turned into the one `ConsentState` every ad and analytics part reads
 * (kyp/frontend/ads-and-consent.md section 6, P5-FE-06). Tools speak Google Consent Mode: each storage
 * type is `granted` or `denied`. Anything missing, unknown or unreadable counts as `denied`.
 */
import { z } from 'zod';

import { NO_CONSENT, type ConsentState } from '@zappyo/ad-providers';

/** The Consent Mode storage types a tool reports, and that the default snippet sets. */
export const CONSENT_MODE_TYPES = [
  'ad_storage',
  'ad_user_data',
  'ad_personalization',
  'analytics_storage',
] as const;
export type ConsentModeType = (typeof CONSENT_MODE_TYPES)[number];

const ConsentModeValueSchema = z.enum(['granted', 'denied']).catch('denied');

/** A tool's Consent Mode signals; a missing or unknown value is read as `denied`. */
export const ConsentSignalsSchema = z.object({
  ad_storage: ConsentModeValueSchema,
  ad_user_data: ConsentModeValueSchema,
  ad_personalization: ConsentModeValueSchema,
  analytics_storage: ConsentModeValueSchema,
});
export type ConsentSignals = z.infer<typeof ConsentSignalsSchema>;

/** What the consent tool said: a choice, nothing yet (no answer from the visitor), or a failure. */
export type ConsentToolReading =
  { status: 'answered'; signals: ConsentSignals } | { status: 'pending' } | { status: 'failed' };

/** Reads a tool's raw signals; anything that is not an object is a failure. */
export function readConsentSignals(raw: unknown): ConsentToolReading {
  const parsed = ConsentSignalsSchema.safeParse(raw);
  return parsed.success ? { status: 'answered', signals: parsed.data } : { status: 'failed' };
}

/**
 * The state the signals allow. Ads need `ad_storage`; personalised ads also need `ad_user_data` and
 * `ad_personalization`; analytics need `analytics_storage`.
 */
export function consentStateFromSignals(signals: ConsentSignals): ConsentState {
  const adsAllowed = signals.ad_storage === 'granted';
  return {
    adsAllowed,
    personalisedAdsAllowed:
      adsAllowed && signals.ad_user_data === 'granted' && signals.ad_personalization === 'granted',
    analyticsAllowed: signals.analytics_storage === 'granted',
  };
}

/** The state of a reading: pending and failed are "not given" (the tool failing never allows anything). */
export function consentStateFromReading(reading: ConsentToolReading): ConsentState {
  return reading.status === 'answered' ? consentStateFromSignals(reading.signals) : NO_CONSENT;
}

/** Whether two readings say the same. */
export function isSameReading(left: ConsentToolReading, right: ConsentToolReading): boolean {
  if (left.status !== 'answered' || right.status !== 'answered') {
    return left.status === right.status;
  }
  return CONSENT_MODE_TYPES.every((type) => left.signals[type] === right.signals[type]);
}

/**
 * The previous reading while the new one says the same, else the new one: an adapter's `read` gives the
 * same object until the answer changes, as React's store snapshots must.
 */
export function keepSameReading(
  previous: ConsentToolReading,
  next: ConsentToolReading,
): ConsentToolReading {
  return isSameReading(previous, next) ? previous : next;
}
