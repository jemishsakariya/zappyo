import type { SaveSettingsBody } from '@zappyo/validation';

import { apiClient } from '@/services/api-client';

import { GamesSettingsGroupSchema, type GamesSettingsGroup } from '../lib/games-settings';
import {
  PlayerSettingsGroupSchema,
  RegistrationSettingsGroupSchema,
  type PlayerSettingsGroup,
  type RegistrationSettingsGroup,
} from '../lib/player-settings';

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

/** `GET /settings/registration`: whether visitors can create player accounts (P3-AD-10). */
export function getRegistrationSettings(signal?: AbortSignal): Promise<RegistrationSettingsGroup> {
  return apiClient.get('/settings/registration', RegistrationSettingsGroupSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `PUT /settings/registration`: the whole group, from the `updatedAt` the form loaded. */
export function saveRegistrationSettings(
  body: SaveSettingsBody,
): Promise<RegistrationSettingsGroup> {
  return apiClient.send('PUT', '/settings/registration', RegistrationSettingsGroupSchema, { body });
}

/** `GET /settings/player`: the rating minimum and the largest saved progress (P3-AD-10). */
export function getPlayerSettings(signal?: AbortSignal): Promise<PlayerSettingsGroup> {
  return apiClient.get('/settings/player', PlayerSettingsGroupSchema, {
    ...(signal === undefined ? {} : { signal }),
  });
}

/** `PUT /settings/player`: the whole group, from the `updatedAt` the form loaded. */
export function savePlayerSettings(body: SaveSettingsBody): Promise<PlayerSettingsGroup> {
  return apiClient.send('PUT', '/settings/player', PlayerSettingsGroupSchema, { body });
}
