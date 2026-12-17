import { PublicSettingsSchema, type PublicSettings } from '@zappyo/validation';

import { createApiClient } from '@/services/api-client';

/*
 * The website's public settings (`GET /v1/settings`), read by every signed-in admin for the top-bar
 * Maintenance mode chip (P7-AD-07): the `maintenance` group itself needs `settings.manage`.
 */

/** The public routes, on the same origin as the admin routes. */
const publicApi = createApiClient({ baseUrl: '/api/v1' });

/** `GET /v1/settings`: only what the website needs, built field by field by the API. */
export function getPublicSettings(signal?: AbortSignal): Promise<PublicSettings> {
  return publicApi.get('/settings', PublicSettingsSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}
