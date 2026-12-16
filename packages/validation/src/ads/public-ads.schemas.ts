/**
 * `GET /v1/ads/config` (P5-BE-07; decision 0027 point 5): one answer for the whole site, built field by
 * field from public values. Per-game rules come from the public game (`isAdsEnabled`,
 * `ageClassification`); the website's decision function combines them on the server.
 */
import { z } from 'zod';

import {
  AdCampaignKindSchema,
  AdDeviceSchema,
  AdPageTypeSchema,
  AdProviderKeySchema,
  InGameAdFormatSchema,
} from './ad-enums.js';
import { AdPlacementSizesSchema } from './ad-inventory.schemas.js';
import { ConsentToolSchema, WithoutConsentSchema } from './ads-settings.js';

/** A campaign that has not ended, with its dates: the website shows it only between them. */
export const PublicAdCampaignSchema = z.object({
  id: z.string(),
  kind: AdCampaignKindSchema,
  imageUrl: z.url(),
  imageWidth: z.number().int().min(1),
  imageHeight: z.number().int().min(1),
  altText: z.string(),
  /** An `https://` address or a path on this site. */
  targetUrl: z.string(),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime().nullable(),
  priority: z.number().int(),
});

export const PublicAdPlacementSchema = z.object({
  key: z.string(),
  pageTypes: z.array(AdPageTypeSchema),
  devices: z.array(AdDeviceSchema),
  sizes: AdPlacementSizesSchema,
  /** Which provider fills it; test mode draws the `test` provider instead. */
  filledBy: AdProviderKeySchema.nullable(),
  /** The AdSense unit id, for `adsense_display`. */
  unitId: z.string().nullable(),
  /** For `internal_promo`: the campaigns that have not ended. */
  campaigns: z.array(PublicAdCampaignSchema),
});

export const PublicAdProviderSchema = z.object({
  key: AdProviderKeySchema,
  /** The Google publisher id for the Google providers; `null` for `internal_promo`. */
  publisherId: z.string().nullable(),
  /** H5 Games Ads only: the custom channel. */
  adChannelId: z.string().nullable(),
});

export const PublicAdsConfigSchema = z.object({
  /** `false` while the emergency switch is off: then nothing else is listed. */
  isEnabled: z.boolean(),
  testMode: z.boolean(),
  /** The enabled providers with their public ids. */
  providers: z.array(PublicAdProviderSchema),
  /** The enabled placements that something can fill (every enabled placement in test mode). */
  placements: z.array(PublicAdPlacementSchema),
  inGame: z.object({
    /** The formats a game may ask for: those an enabled provider serves through an enabled unit (both in test mode). */
    formats: z.array(InGameAdFormatSchema),
    /** The provider that serves them, or `null` (also in test mode, which uses `test`). */
    provider: AdProviderKeySchema.nullable(),
    preGameAdsEnabled: z.boolean(),
    midGameAdsEnabled: z.boolean(),
    interstitialMinSeconds: z.number().int(),
    interstitialMaxPerSession: z.number().int(),
  }),
  consent: z.object({
    requireConsent: z.boolean(),
    tool: ConsentToolSchema,
    toolId: z.string().nullable(),
    withoutConsent: WithoutConsentSchema,
  }),
});

/** The answer while ads are off, and what the website uses when it cannot read the configuration. */
export const ADS_OFF_CONFIG: z.infer<typeof PublicAdsConfigSchema> = {
  isEnabled: false,
  testMode: false,
  providers: [],
  placements: [],
  inGame: {
    formats: [],
    provider: null,
    preGameAdsEnabled: false,
    midGameAdsEnabled: false,
    interstitialMinSeconds: 180,
    interstitialMaxPerSession: 0,
  },
  consent: {
    requireConsent: true,
    tool: 'NONE',
    toolId: null,
    withoutConsent: 'NO_PROVIDER_ADS',
  },
};

export type PublicAdCampaign = z.infer<typeof PublicAdCampaignSchema>;
export type PublicAdPlacement = z.infer<typeof PublicAdPlacementSchema>;
export type PublicAdProvider = z.infer<typeof PublicAdProviderSchema>;
export type PublicAdsConfig = z.infer<typeof PublicAdsConfigSchema>;
