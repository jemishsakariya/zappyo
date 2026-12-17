/**
 * Google Analytics in the Content Security Policy (P7-FE-06; kyp/frontend/security.md section 3). Its hosts
 * are allowed only while an admin has set a measurement id (`googleAnalyticsMeasurementId` of the public
 * settings): with none, the policy names no Google Analytics host. The hosts are Google's own list for
 * Google Analytics 4. Kept free of server-only imports, like `security-headers.ts`, for `proxy.ts`.
 */
import type { ProviderCspSources } from '@zappyo/ad-providers';
import { GoogleAnalyticsMeasurementIdSchema } from '@zappyo/validation';

/** Where the Google tag (`gtag.js`) is loaded from. */
export const GOOGLE_TAG_ORIGIN = 'https://www.googletagmanager.com';

/** What Google Analytics 4 needs: its script, and where it sends hits and pixels. */
export const GOOGLE_ANALYTICS_CSP_SOURCES: ProviderCspSources = {
  scriptSources: ['https://*.googletagmanager.com'],
  frameSources: [],
  imageSources: ['https://*.google-analytics.com', 'https://*.googletagmanager.com'],
  connectSources: [
    'https://*.google-analytics.com',
    'https://*.analytics.google.com',
    'https://*.googletagmanager.com',
  ],
};

/** The measurement id when it is a real one (`G-…`), else `null`: a strange value loads nothing. */
export function googleAnalyticsIdOf(value: string | null): string | null {
  if (value === null) {
    return null;
  }
  const checked = GoogleAnalyticsMeasurementIdSchema.safeParse(value);
  return checked.success && checked.data === value ? checked.data : null;
}

/** The policy's Google Analytics sources: Google's hosts with a valid measurement id, none without. */
export function googleAnalyticsCspSources(measurementId: string | null): ProviderCspSources | null {
  return googleAnalyticsIdOf(measurementId) === null ? null : GOOGLE_ANALYTICS_CSP_SOURCES;
}
