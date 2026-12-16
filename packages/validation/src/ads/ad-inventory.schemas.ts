/**
 * Placements, ad units and campaigns (P5-BE-03 to P5-BE-05; decision 0027 points 3, 4 and 10).
 */
import { z } from 'zod';

import { IdSchema } from '../common/ids.js';
import { HttpsUrlSchema } from '../common/formats.js';
import { PaginationQuerySchema } from '../common/pagination.js';
import { sortValues } from '../common/sort.js';
import { MediaAssetSummarySchema } from '../media/media.schemas.js';
import {
  AdCampaignKindSchema,
  AdDeviceSchema,
  AdFormatSchema,
  AdPageTypeSchema,
  AdProviderKeySchema,
} from './ad-enums.js';

const eachOnce = (values: readonly string[]): boolean => new Set(values).size === values.length;

// ── Placements ────────────────────────────────────────────────────────────────────────────────────────

/** A placement key: snake_case, as the website names it. */
export const AdPlacementKeySchema = z
  .string()
  .trim()
  .regex(
    /^[a-z][a-z0-9_]{1,62}$/,
    'Use 2 to 63 lower-case letters, digits and underscores, starting with a letter.',
  );

/** A reserved width or height in CSS pixels. */
export const AdDimensionSchema = z.number().int().min(1).max(2_000);

export const AdSizeSchema = z.strictObject({ width: AdDimensionSchema, height: AdDimensionSchema });

export const AdPlacementSizesSchema = z.strictObject({
  desktop: AdSizeSchema,
  phone: AdSizeSchema,
});

const PageTypesSchema = z
  .array(AdPageTypeSchema)
  .min(1, 'Choose at least one page type.')
  .refine(eachOnce, { message: 'Each page type may appear once.' });

const DevicesSchema = z
  .array(AdDeviceSchema)
  .min(1, 'Choose at least one device.')
  .refine(eachOnce, { message: 'Each device may appear once.' });

export const AdminAdPlacementSchema = z.object({
  id: IdSchema,
  key: z.string(),
  name: z.string(),
  description: z.string(),
  /** One of the website's six placements: its key is fixed and it cannot be deleted. */
  isSystem: z.boolean(),
  pageTypes: z.array(AdPageTypeSchema),
  /** The page types it may show on: its own list for a system placement, `home` for the others. */
  allowedPageTypes: z.array(AdPageTypeSchema),
  devices: z.array(AdDeviceSchema),
  sizes: AdPlacementSizesSchema,
  filledBy: AdProviderKeySchema.nullable(),
  isEnabled: z.boolean(),
  sortOrder: z.number().int(),
  /** The linked ad unit, when one fills it. */
  unit: z
    .object({ id: IdSchema, name: z.string(), providerUnitId: z.string(), isEnabled: z.boolean() })
    .nullable(),
  /** Campaigns running now in it. */
  runningCampaigns: z.number().int().min(0),
  updatedAt: z.iso.datetime(),
});

export const AdPlacementParamsSchema = z.object({ placementId: IdSchema });

/** A new placement is for the homepage only (an `AD_SLOT` section draws it). */
export const CreateAdPlacementBodySchema = z.strictObject({
  key: AdPlacementKeySchema,
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(300).default(''),
  devices: DevicesSchema,
  sizes: AdPlacementSizesSchema,
  filledBy: AdProviderKeySchema.nullable().default(null),
  isEnabled: z.boolean().default(false),
});

/** Every field but the key may change; a system placement's page types only narrow. */
export const UpdateAdPlacementBodySchema = z.strictObject({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(300).optional(),
  pageTypes: PageTypesSchema.optional(),
  devices: DevicesSchema.optional(),
  sizes: AdPlacementSizesSchema.optional(),
  filledBy: AdProviderKeySchema.nullable().optional(),
  isEnabled: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
  updatedAt: z.iso.datetime(),
});

// ── Ad units ──────────────────────────────────────────────────────────────────────────────────────────

export const AdminAdUnitSchema = z.object({
  id: IdSchema,
  provider: AdProviderKeySchema,
  format: AdFormatSchema,
  name: z.string(),
  providerUnitId: z.string(),
  placement: z.object({ id: IdSchema, key: z.string(), name: z.string() }).nullable(),
  isEnabled: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const AdUnitParamsSchema = z.object({ unitId: IdSchema });

/**
 * A display unit links to one placement (at most one unit per placement); an in-game unit has none. The
 * provider must serve the format, and the unit id must match the provider's pattern (checked by the API).
 */
export const CreateAdUnitBodySchema = z.strictObject({
  provider: AdProviderKeySchema,
  format: AdFormatSchema,
  name: z.string().trim().min(1).max(100),
  providerUnitId: z.string().trim().max(100).default(''),
  placementId: IdSchema.nullable().default(null),
  isEnabled: z.boolean().default(true),
});

export const UpdateAdUnitBodySchema = z.strictObject({
  name: z.string().trim().min(1).max(100).optional(),
  providerUnitId: z.string().trim().max(100).optional(),
  placementId: IdSchema.nullable().optional(),
  isEnabled: z.boolean().optional(),
  updatedAt: z.iso.datetime(),
});

// ── Campaigns ─────────────────────────────────────────────────────────────────────────────────────────

/** A path on this site: one leading `/`, no host. */
const SitePathSchema = z
  .string()
  .trim()
  .max(500)
  .regex(/^\/(?!\/)[^\s\\]*$/, 'Use a path on this site that starts with /.');

/** Where a campaign leads: an `https://` address or a path on our own site. */
export const AdCampaignTargetSchema = z.union([SitePathSchema, HttpsUrlSchema], {
  error: 'Use an https:// address or a path on this site that starts with /.',
});

/** Calculated from the dates and the switch. */
export const AD_CAMPAIGN_STATUSES = ['SCHEDULED', 'RUNNING', 'ENDED', 'OFF'] as const;
export const AdCampaignStatusSchema = z.enum(AD_CAMPAIGN_STATUSES);

/** A campaign's status at a moment. */
export function campaignStatusAt(
  campaign: { isEnabled: boolean; startsAt: Date; endsAt: Date | null },
  now: Date,
): z.infer<typeof AdCampaignStatusSchema> {
  if (!campaign.isEnabled) {
    return 'OFF';
  }
  if (campaign.endsAt !== null && campaign.endsAt <= now) {
    return 'ENDED';
  }
  return campaign.startsAt > now ? 'SCHEDULED' : 'RUNNING';
}

export const AdminAdCampaignSchema = z.object({
  id: IdSchema,
  kind: AdCampaignKindSchema,
  name: z.string(),
  imageMediaId: IdSchema,
  image: MediaAssetSummarySchema.nullable(),
  targetUrl: z.string(),
  altText: z.string(),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime().nullable(),
  priority: z.number().int(),
  isEnabled: z.boolean(),
  status: AdCampaignStatusSchema,
  placements: z.array(z.object({ id: IdSchema, key: z.string(), name: z.string() })),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const AdCampaignParamsSchema = z.object({ campaignId: IdSchema });

export const AD_CAMPAIGN_SORT_FIELDS = ['startsAt', 'priority', 'name', 'createdAt'] as const;

/** `GET /v1/admin/ads/campaigns`: newest start first by default; `status` as `campaignStatusAt` gives it. */
export const ListAdCampaignsQuerySchema = PaginationQuerySchema.extend({
  status: AdCampaignStatusSchema.optional(),
  sort: z.enum(sortValues(AD_CAMPAIGN_SORT_FIELDS)).default('-startsAt'),
});

const CampaignFieldsSchema = z.strictObject({
  kind: AdCampaignKindSchema,
  name: z.string().trim().min(1).max(100),
  imageMediaId: IdSchema,
  targetUrl: AdCampaignTargetSchema,
  altText: z.string().trim().min(1, 'Describe the image for people who cannot see it.').max(200),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime().nullable(),
  priority: z.number().int().min(0).max(100),
  isEnabled: z.boolean(),
  placementIds: z
    .array(IdSchema)
    .min(1, 'Choose at least one placement.')
    .max(50)
    .refine(eachOnce, { message: 'Each placement may appear once.' }),
});

const endsAfterStart = (campaign: { startsAt: string; endsAt: string | null }): boolean =>
  campaign.endsAt === null || Date.parse(campaign.endsAt) > Date.parse(campaign.startsAt);
const ENDS_AFTER_START = { message: 'The end must be after the start.', path: ['endsAt'] };

export const CreateAdCampaignBodySchema = CampaignFieldsSchema.refine(
  endsAfterStart,
  ENDS_AFTER_START,
);

/** Every field is sent: the form replaces the campaign. */
export const UpdateAdCampaignBodySchema = CampaignFieldsSchema.extend({
  updatedAt: z.iso.datetime(),
}).refine(endsAfterStart, ENDS_AFTER_START);

export type AdSize = z.infer<typeof AdSizeSchema>;
export type AdPlacementSizes = z.infer<typeof AdPlacementSizesSchema>;
export type AdminAdPlacement = z.infer<typeof AdminAdPlacementSchema>;
export type CreateAdPlacementBody = z.infer<typeof CreateAdPlacementBodySchema>;
export type UpdateAdPlacementBody = z.infer<typeof UpdateAdPlacementBodySchema>;
export type AdminAdUnit = z.infer<typeof AdminAdUnitSchema>;
export type CreateAdUnitBody = z.infer<typeof CreateAdUnitBodySchema>;
export type UpdateAdUnitBody = z.infer<typeof UpdateAdUnitBodySchema>;
export type AdCampaignStatus = z.infer<typeof AdCampaignStatusSchema>;
export type AdminAdCampaign = z.infer<typeof AdminAdCampaignSchema>;
export type CreateAdCampaignBody = z.infer<typeof CreateAdCampaignBodySchema>;
export type ListAdCampaignsQuery = z.infer<typeof ListAdCampaignsQuerySchema>;
export type UpdateAdCampaignBody = z.infer<typeof UpdateAdCampaignBodySchema>;
