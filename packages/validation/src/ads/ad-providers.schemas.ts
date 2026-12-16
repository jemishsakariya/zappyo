/**
 * Ad providers (P5-BE-02): each known provider has its own schema for its public values and its secret
 * values. An admin can change only these typed fields: never a script or a free-form snippet
 * (kyp/security.md section 4.4).
 */
import { z } from 'zod';

import { IdSchema } from '../common/ids.js';
import {
  AdConnectionStatusSchema,
  AdFormatSchema,
  AdProviderKeySchema,
  type AdProviderKey,
} from './ad-enums.js';

/** A Google publisher id as the ad tag writes it: `ca-pub-` and 10 to 16 digits. */
export const GooglePublisherIdSchema = z
  .string()
  .trim()
  .regex(/^ca-pub-\d{10,16}$/, 'Use the publisher id as Google shows it: ca-pub- and 16 digits.');

/** An AdSense ad unit (slot) id: 10 digits. */
export const AdsenseSlotIdSchema = z
  .string()
  .trim()
  .regex(/^\d{10}$/, 'Use the ad unit id as AdSense shows it: 10 digits.');

/** An AdSense custom channel id: digits only. */
export const AdsenseChannelIdSchema = z
  .string()
  .trim()
  .regex(/^\d{1,20}$/, 'Use the channel id as AdSense shows it: digits only.');

export const InternalPromoPublicConfigSchema = z.strictObject({});

export const AdsenseDisplayPublicConfigSchema = z.strictObject({
  /** Needed before the provider can be switched on. */
  publisherId: GooglePublisherIdSchema.nullable(),
});

export const H5GamesAdsPublicConfigSchema = z.strictObject({
  /** Needed before the provider can be switched on. The same account as AdSense. */
  publisherId: GooglePublisherIdSchema.nullable(),
  /** An optional custom channel for in-game ads, so their earnings show apart in AdSense. */
  adChannelId: AdsenseChannelIdSchema.nullable(),
});

/** Each provider's public values. They reach the website, so they hold nothing secret. */
export const AD_PROVIDER_PUBLIC_CONFIG = {
  internal_promo: InternalPromoPublicConfigSchema,
  adsense_display: AdsenseDisplayPublicConfigSchema,
  h5_games_ads: H5GamesAdsPublicConfigSchema,
} as const;

/** The values every provider row starts with. */
export const AD_PROVIDER_PUBLIC_DEFAULTS: {
  readonly [Key in AdProviderKey]: z.infer<(typeof AD_PROVIDER_PUBLIC_CONFIG)[Key]>;
} = {
  internal_promo: {},
  adsense_display: { publisherId: null },
  h5_games_ads: { publisherId: null, adChannelId: null },
};

/**
 * Each provider's secret fields, saved encrypted and never sent back. Only the AdSense reporting access
 * (P5-BE-11, blocked until approval) is secret.
 */
export const AD_PROVIDER_SECRET_FIELDS: { readonly [Key in AdProviderKey]: readonly string[] } = {
  internal_promo: [],
  adsense_display: ['reportingRefreshToken'],
  h5_games_ads: [],
};

/** The public fields a provider needs before it can be switched on. */
export const AD_PROVIDER_REQUIRED_FIELDS: { readonly [Key in AdProviderKey]: readonly string[] } = {
  internal_promo: [],
  adsense_display: ['publisherId'],
  h5_games_ads: ['publisherId'],
};

/** The name the admin panel shows. */
export const AD_PROVIDER_NAMES: { readonly [Key in AdProviderKey]: string } = {
  internal_promo: 'Internal promotions',
  adsense_display: 'AdSense display',
  h5_games_ads: 'H5 Games Ads',
};

/** Providers whose real ads need Google's approval of the site. */
export const AD_PROVIDER_NEEDS_APPROVAL: { readonly [Key in AdProviderKey]: boolean } = {
  internal_promo: false,
  adsense_display: true,
  h5_games_ads: true,
};

/** The public fields that are still empty though the provider needs them to be switched on. */
export function missingProviderFields(
  provider: AdProviderKey,
  publicConfig: Readonly<Record<string, unknown>>,
): string[] {
  return AD_PROVIDER_REQUIRED_FIELDS[provider].filter((field) => {
    const value = publicConfig[field];
    return value === null || value === undefined || value === '';
  });
}

// ── Admin API ─────────────────────────────────────────────────────────────────────────────────────────

export const AdminAdProviderSchema = z.object({
  id: IdSchema,
  key: AdProviderKeySchema,
  name: z.string(),
  formats: z.array(AdFormatSchema),
  isEnabled: z.boolean(),
  publicConfig: z.record(z.string(), z.unknown()),
  /** Whether each secret field is set; a secret value is never sent back. */
  secrets: z.record(z.string(), z.object({ isSet: z.boolean() })),
  /** The public fields still missing before it can be switched on. */
  missingFields: z.array(z.string()),
  needsApproval: z.boolean(),
  connectionStatus: AdConnectionStatusSchema,
  connectionMessage: z.string(),
  lastCheckedAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime(),
});

export const AdProviderParamsSchema = z.object({ providerId: IdSchema });

/**
 * `PATCH /v1/admin/ads/providers/{providerId}`. `publicConfig` is checked with the provider's schema and
 * replaces the stored values. In `secrets`, a string sets a secret, `null` clears it and a missing name
 * keeps it. Switching on with a required field missing is refused.
 */
export const UpdateAdProviderBodySchema = z.strictObject({
  isEnabled: z.boolean().optional(),
  publicConfig: z.record(z.string(), z.unknown()).optional(),
  secrets: z.record(z.string(), z.string().min(1).max(4_000).nullable()).optional(),
  updatedAt: z.iso.datetime(),
});

/** What `test-connection` found. */
export const AdProviderCheckSchema = z.object({
  connectionStatus: AdConnectionStatusSchema,
  connectionMessage: z.string(),
  lastCheckedAt: z.iso.datetime(),
});

export type AdminAdProvider = z.infer<typeof AdminAdProviderSchema>;
export type UpdateAdProviderBody = z.infer<typeof UpdateAdProviderBodySchema>;
export type AdProviderCheck = z.infer<typeof AdProviderCheckSchema>;
export type AdsenseDisplayPublicConfig = z.infer<typeof AdsenseDisplayPublicConfigSchema>;
export type H5GamesAdsPublicConfig = z.infer<typeof H5GamesAdsPublicConfigSchema>;
