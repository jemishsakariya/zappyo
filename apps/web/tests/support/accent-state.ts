/**
 * Test helpers for the site accent (P8-FE-11). They change the `accent` of the `general` settings group as
 * an admin save does: the value written straight to PostgreSQL, the API's cached public settings dropped
 * and the website's `settings` tag refreshed. The stored group is put back afterwards.
 */
import type { Accent } from '@zappyo/validation';
import type { APIRequestContext } from '@playwright/test';

import { dropCachedPublicSettings } from './backend-state';
import { refreshCaches } from './cache-refresh';
import { withClient } from './database';

/** The stored `general` group as JSON text, to put back after a test. */
export type SavedGeneralSettings = { value: string };

export async function saveGeneralSettings(): Promise<SavedGeneralSettings> {
  return withClient(async (client) => {
    const result = await client.query<{ value: string }>(
      `select value::text as value from site_settings where group_key = 'general'`,
    );
    const row = result.rows[0];
    if (row === undefined) {
      throw new Error('The general settings group is missing. Run pnpm db:seed.');
    }
    return row;
  });
}

/** Makes the public settings stale everywhere, as the API does after a settings save. */
async function refreshSettings(request: APIRequestContext): Promise<void> {
  await dropCachedPublicSettings();
  await refreshCaches(request, ['settings']);
}

/** Stores this accent in the `general` group, keeping its other values, and refreshes the settings. */
export async function storeAccent(request: APIRequestContext, accent: Accent): Promise<void> {
  await withClient((client) =>
    client.query(
      `update site_settings set value = value || $1::jsonb, updated_at = now()
       where group_key = 'general'`,
      [JSON.stringify({ accent })],
    ),
  );
  await refreshSettings(request);
}

/** Puts the `general` group back as it was and refreshes the settings. */
export async function restoreGeneralSettings(
  request: APIRequestContext,
  saved: SavedGeneralSettings,
): Promise<void> {
  await withClient((client) =>
    client.query(
      `update site_settings set value = $1::jsonb, updated_at = now() where group_key = 'general'`,
      [saved.value],
    ),
  );
  await refreshSettings(request);
}
