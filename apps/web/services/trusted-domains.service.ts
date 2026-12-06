/**
 * The trusted external domains from the API's public settings, for the website's `frame-src`
 * (kyp/frontend/decisions/FE-0016-external-frame-hosts-from-public-settings.md). Called by `proxy.ts`
 * through the cache in `lib/external-frame-sources.ts`. The proxy is not a server component, so it passes
 * the API's private address itself.
 */
import { dataOf, PublicSettingsSchema } from '@zappyo/validation';

import { apiRequest } from './api-client';

/** A page waits at most this long for the list; without it, external games are not framed. */
export const TRUSTED_DOMAINS_TIMEOUT_MS = 2_000;

const PublicSettingsResponseSchema = dataOf(PublicSettingsSchema);

/** Reads the trusted domains, never from a cache. Throws the API client's typed errors. */
export async function fetchTrustedDomains(apiInternalUrl: string): Promise<readonly string[]> {
  const response = await apiRequest('/v1/settings', {
    schema: PublicSettingsResponseSchema,
    baseUrl: apiInternalUrl,
    signal: AbortSignal.timeout(TRUSTED_DOMAINS_TIMEOUT_MS),
  });
  return response.data.trustedExternalDomains;
}
