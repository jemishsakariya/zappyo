/**
 * The maintenance switch from the API's public settings (`GET /v1/settings`, which stays open in
 * maintenance mode), for `proxy.ts` through the cache in `lib/maintenance.ts`. The proxy is not a server
 * component, so it passes the API's private address itself.
 */
import { dataOf, PublicSettingsSchema } from '@zappyo/validation';

import type { MaintenanceState } from '@/lib/maintenance';

import { apiRequest } from './api-client';

/** A page waits at most this long for the switch; without an answer the last one read is kept. */
export const MAINTENANCE_TIMEOUT_MS = 2_000;

const PublicSettingsResponseSchema = dataOf(PublicSettingsSchema);

/**
 * Reads the switch, its message and wait, and the site name, never from a cache. Throws the API client's
 * typed errors.
 */
export async function fetchMaintenance(apiInternalUrl: string): Promise<MaintenanceState> {
  const response = await apiRequest('/v1/settings', {
    schema: PublicSettingsResponseSchema,
    baseUrl: apiInternalUrl,
    signal: AbortSignal.timeout(MAINTENANCE_TIMEOUT_MS),
  });
  const { maintenance, siteName } = response.data;
  return {
    isEnabled: maintenance.isEnabled,
    message: maintenance.message,
    retryAfterSeconds: maintenance.retryAfterSeconds,
    siteName,
  };
}
