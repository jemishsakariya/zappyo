/**
 * The visitor's consent as every ad and analytics part reads it (kyp/frontend/ads-and-consent.md section 6).
 * The website's `features/consent` turns the consent tool's signals into this object; adapters only read it.
 */
import { z } from 'zod';

export const ConsentStateSchema = z.strictObject({
  /** Provider ads may be requested at all (personalised or not). */
  adsAllowed: z.boolean(),
  /** Personalised ads may be requested. Never true without `adsAllowed`. */
  personalisedAdsAllowed: z.boolean(),
  /** Analytics cookies and scripts may load. */
  analyticsAllowed: z.boolean(),
});

/** The visitor's consent for ads and analytics. */
export type ConsentState = z.infer<typeof ConsentStateSchema>;

/** Nothing allowed: the state before the visitor chooses, and when the consent tool fails. */
export const NO_CONSENT: ConsentState = {
  adsAllowed: false,
  personalisedAdsAllowed: false,
  analyticsAllowed: false,
};

/** Everything allowed: consent given, or a region where none is needed. */
export const FULL_CONSENT: ConsentState = {
  adsAllowed: true,
  personalisedAdsAllowed: true,
  analyticsAllowed: true,
};
