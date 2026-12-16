/**
 * Ad reports (P5-BE-10) and the per-game ads switch (P5-BE-09). Report numbers come only from the
 * providers' own reports (`ad_reporting_snapshots`); we never invent impressions, clicks or earnings.
 */
import { z } from 'zod';

import { IdSchema } from '../common/ids.js';
import { CalendarDateSchema } from '../common/formats.js';
import { AdProviderKeySchema } from './ad-enums.js';

/** What a report row can be split by. */
export const AD_REPORT_BREAKDOWNS = ['date', 'placement', 'game', 'device', 'country'] as const;
export const AdReportBreakdownSchema = z.enum(AD_REPORT_BREAKDOWNS);

/** `WAITING_FOR_PROVIDER_APPROVAL` while no provider has sent a report (P5-BE-11 is blocked). */
export const AD_REPORT_STATUSES = ['READY', 'WAITING_FOR_PROVIDER_APPROVAL'] as const;
export const AdReportStatusSchema = z.enum(AD_REPORT_STATUSES);

/** The longest date range of one report, in days. */
export const AD_REPORT_MAX_DAYS = 366;

export const AdReportQuerySchema = z
  .object({
    from: CalendarDateSchema,
    to: CalendarDateSchema,
    breakdown: AdReportBreakdownSchema.default('date'),
    provider: AdProviderKeySchema.optional(),
    placement: z.string().trim().max(63).optional(),
    gameId: IdSchema.optional(),
    device: z.string().trim().max(20).optional(),
    country: z
      .string()
      .trim()
      .regex(/^[A-Z]{2}$/, 'Use a two-letter country code.')
      .optional(),
  })
  .refine((query) => query.from <= query.to, {
    message: 'The start must not be after the end.',
    path: ['from'],
  })
  .refine(
    (query) => (Date.parse(query.to) - Date.parse(query.from)) / 86_400_000 < AD_REPORT_MAX_DAYS,
    { message: `Choose at most ${String(AD_REPORT_MAX_DAYS)} days.`, path: ['to'] },
  );

/** The derived values, each `null` when its divisor is zero. */
export const AdReportMetricsSchema = z.object({
  adRequests: z.number().int().min(0),
  impressions: z.number().int().min(0),
  clicks: z.number().int().min(0),
  estimatedEarningsMicros: z.number().int().min(0),
  /** Impressions per request, 0 to 1. */
  fillRate: z.number().min(0).nullable(),
  /** Clicks per impression, 0 to 1. */
  clickThroughRate: z.number().min(0).nullable(),
  /** Earnings per thousand impressions, in micros. */
  cpmMicros: z.number().min(0).nullable(),
  /** Earnings per thousand requests, in micros. */
  rpmMicros: z.number().min(0).nullable(),
});

export const AdReportSchema = z.object({
  status: AdReportStatusSchema,
  /** The provider each number came from: "Reported by …". */
  providers: z.array(AdProviderKeySchema),
  currency: z.string().nullable(),
  breakdown: AdReportBreakdownSchema,
  totals: AdReportMetricsSchema,
  rows: z.array(AdReportMetricsSchema.extend({ key: z.string() })),
});

type Counts = {
  adRequests: number;
  impressions: number;
  clicks: number;
  estimatedEarningsMicros: number;
};

/** The derived values of stored counts; a zero divisor gives `null`, never a made-up number. */
export function adReportMetrics(counts: Counts): z.infer<typeof AdReportMetricsSchema> {
  const ratio = (top: number, bottom: number): number | null =>
    bottom === 0 ? null : top / bottom;
  const perThousand = (top: number, bottom: number): number | null =>
    bottom === 0 ? null : (top * 1_000) / bottom;
  return {
    ...counts,
    fillRate: ratio(counts.impressions, counts.adRequests),
    clickThroughRate: ratio(counts.clicks, counts.impressions),
    cpmMicros: perThousand(counts.estimatedEarningsMicros, counts.impressions),
    rpmMicros: perThousand(counts.estimatedEarningsMicros, counts.adRequests),
  };
}

// ── Per-game ads (P5-BE-09) ───────────────────────────────────────────────────────────────────────────

/** `GET /v1/admin/games/{gameId}/ads`: open to `ads.manage` or `games.edit`. */
export const AdminGameAdsSchema = z.object({
  isAdsEnabled: z.boolean(),
  /** The game asks for these through the SDK (its runtime capabilities `ADS_INTERSTITIAL`, `ADS_REWARDED`). */
  capabilities: z.object({ interstitial: z.boolean(), rewarded: z.boolean() }),
  ageClassification: z.string(),
  updatedAt: z.iso.datetime(),
});

/** `PUT /v1/admin/games/{gameId}/ads`: a game edit (`updatedAt` as loaded). */
export const SaveGameAdsBodySchema = z.strictObject({
  isAdsEnabled: z.boolean(),
  updatedAt: z.iso.datetime(),
});

export type AdReportBreakdown = z.infer<typeof AdReportBreakdownSchema>;
export type AdReportStatus = z.infer<typeof AdReportStatusSchema>;
export type AdReportQuery = z.infer<typeof AdReportQuerySchema>;
export type AdReportMetrics = z.infer<typeof AdReportMetricsSchema>;
export type AdReport = z.infer<typeof AdReportSchema>;
export type AdminGameAds = z.infer<typeof AdminGameAdsSchema>;
export type SaveGameAdsBody = z.infer<typeof SaveGameAdsBodySchema>;
