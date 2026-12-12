import type { SaveSettingsBody } from '@zappyo/validation';

import { apiClient } from '@/services/api-client';

import { GamesSettingsGroupSchema, type GamesSettingsGroup } from '../lib/games-settings';

/*
 * Plain calls to the settings routes (kyp/backend/api-design.md, settings). No React here: the hooks that
 * cache them are in settings.queries.ts. Every route needs `settings.manage`. The `games` group has no
 * secrets, so its answer holds every value.
 */

/** `GET /settings/games`: the trusted external domains and the build retention. */
export function getGamesSettings(signal?: AbortSignal): Promise<GamesSettingsGroup> {
  return apiClient.get('/settings/games', GamesSettingsGroupSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/**
 * `PUT /settings/games`: replaces the whole group, from the `updatedAt` the form loaded (`409
 * STALE_UPDATE` when someone saved in between).
 */
export function saveGamesSettings(body: SaveSettingsBody): Promise<GamesSettingsGroup> {
  return apiClient.send('PUT', '/settings/games', GamesSettingsGroupSchema, { body });
}
