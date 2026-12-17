/**
 * The trusted external domains and the ad sources from the API's public settings, for the website's
 * Content Security Policy (kyp/frontend/decisions/FE-0016-external-frame-hosts-from-public-settings.md;
 * P5-FE-13). Called by `proxy.ts` through the cache in `lib/external-frame-sources.ts`. The proxy is not a
 * server component, so it passes the API's private address itself.
 */
import { dataOf, PublicSettingsSchema } from '@zappyo/validation';

import type { CspSettings } from '@/lib/external-frame-sources';

import { apiRequest } from './api-client';

/** A page waits at most this long for the list; without it, external games are not framed. */
export const TRUSTED_DOMAINS_TIMEOUT_MS = 2_000;

const PublicSettingsResponseSchema = dataOf(PublicSettingsSchema);

/** Reads the policy's settings, never from a cache. Throws the API client's typed errors. */
export async function fetchCspSettings(apiInternalUrl: string): Promise<CspSettings> {
  const response = await apiRequest('/v1/settings', {
    schema: PublicSettingsResponseSchema,
    baseUrl: apiInternalUrl,
    signal: AbortSignal.timeout(TRUSTED_DOMAINS_TIMEOUT_MS),
  });
  return {
    trustedDomains: response.data.trustedExternalDomains,
    adSources: response.data.adSources,
    googleAnalyticsMeasurementId: response.data.googleAnalyticsMeasurementId,
  };
}
