import {
  AnalyticsSettingsSchema,
  GoogleAnalyticsMeasurementIdSchema,
  type AnalyticsSettings,
} from '@zappyo/validation';
import { z } from 'zod';

import { wholeNumber } from './settings-form';

/*
 * The Analytics settings screen (P7-AD-07, settings group `analytics`; decision 0030 section 4): whether the
 * website counts visits and game loads, how long raw events are kept, the trending and popular windows that
 * rank games and give the Hot and Top badges, and an optional Google Analytics measurement id.
 */

export const AnalyticsSettingsGroupSchema = z.object({
  values: AnalyticsSettingsSchema,
  updatedAt: z.iso.datetime().nullable(),
});
export type AnalyticsSettingsGroup = z.infer<typeof AnalyticsSettingsGroupSchema>;

export const AnalyticsFormSchema = z
  .object({
    isCollecting: z.boolean(),
    rawEventRetentionDays: wholeNumber('days', 7, 730),
    trendingWindowDays: wholeNumber('days', 1, 30),
    trendingHalfLifeDays: wholeNumber('days', 1, 30),
    popularWindowDays: wholeNumber('days', 1, 365),
    minimumVisitors: wholeNumber('visitors', 0, 100_000),
    hotBadgeTopCount: wholeNumber('games', 0, 100),
    topBadgeTopCount: wholeNumber('games', 0, 100),
    googleAnalyticsMeasurementId: z
      .string()
      .trim()
      .refine(
        (id) => id === '' || GoogleAnalyticsMeasurementIdSchema.safeParse(id).success,
        'Use a measurement id such as G-AB12CD34EF, or leave it empty.',
      )
      .transform((id) => id.toUpperCase()),
  })
  .refine((values) => values.trendingHalfLifeDays <= values.trendingWindowDays, {
    message: 'The half-life cannot be longer than the trending window.',
    path: ['trendingHalfLifeDays'],
  });
export type AnalyticsSettingsValues = z.input<typeof AnalyticsFormSchema>;
export type AnalyticsSettingsOutput = z.output<typeof AnalyticsFormSchema>;

export function analyticsSettingsValuesOf(settings: AnalyticsSettings): AnalyticsSettingsValues {
  return { ...settings };
}
