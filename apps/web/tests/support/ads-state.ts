/**
 * Test helpers for advertising (P5-FE-04 to P5-FE-14). They change the ad settings, placements and
 * providers by writing straight to PostgreSQL, as an admin save does, then make the API's and the
 * website's cached ad data stale (`refreshAds`), as the API's cache invalidator does: the `ads` read group
 * and tag, and the public settings, whose `adSources` name the providers. `snapshotAds` and `restoreAds`
 * put everything back, so the other tests never see ads.
 */
import type { APIRequestContext, BrowserContext } from '@playwright/test';

import { dropCachedPublicSettings } from './backend-state';
import { refreshCaches } from './cache-refresh';
import { withClient } from './database';
import { uuidV7 } from './game-state';
import { waitForPolicyToFollowSettings } from './policy-state';

/** The six system placements (decision 0027 point 2). */
export const SYSTEM_PLACEMENTS = [
  'home_leaderboard',
  'category_infeed',
  'game_below_player',
  'game_sidebar',
  'blog_list_infeed',
  'blog_post_bottom',
] as const;

/** A publisher id and unit id in Google's formats; nothing is ever asked of Google with them. */
export const TEST_PUBLISHER_ID = 'ca-pub-1234567890123456';
export const TEST_ADSENSE_UNIT = '1234567890';

/** Everything the helpers change, as it was before the test. */
export type AdsSnapshot = {
  ads: string;
  consent: string;
  placements: {
    key: string;
    isEnabled: boolean;
    filledBy: string | null;
    devices: string;
    pageTypes: string;
  }[];
  providers: { key: string; isEnabled: boolean; publicConfig: string }[];
  unitIds: string[];
};

export async function snapshotAds(): Promise<AdsSnapshot> {
  return withClient(async (client) => {
    const settings = await client.query<{ group_key: string; value: string }>(
      `select group_key, value::text as value from site_settings where group_key in ('ads', 'consent')`,
    );
    const valueOf = (group: string): string => {
      const row = settings.rows.find((candidate) => candidate.group_key === group);
      if (row === undefined) {
        throw new Error(`The ${group} settings group is missing. Run pnpm db:seed.`);
      }
      return row.value;
    };
    // The arrays as text (`{DESKTOP,PHONE}`), written back as they were read.
    const placements = await client.query<{
      key: string;
      is_enabled: boolean;
      filled_by: string | null;
      devices: string;
      page_types: string;
    }>(
      `select key, is_enabled, filled_by, devices::text as devices, page_types::text as page_types
       from ad_placements`,
    );
    const providers = await client.query<{ key: string; is_enabled: boolean; config: string }>(
      `select key, is_enabled, public_config::text as config from ad_providers`,
    );
    const units = await client.query<{ id: string }>(`select id from ad_units`);
    return {
      ads: valueOf('ads'),
      consent: valueOf('consent'),
      placements: placements.rows.map((row) => ({
        key: row.key,
        isEnabled: row.is_enabled,
        filledBy: row.filled_by,
        devices: row.devices,
        pageTypes: row.page_types,
      })),
      providers: providers.rows.map((row) => ({
        key: row.key,
        isEnabled: row.is_enabled,
        publicConfig: row.config,
      })),
      unitIds: units.rows.map((row) => row.id),
    };
  });
}

export async function restoreAds(request: APIRequestContext, snapshot: AdsSnapshot): Promise<void> {
  await withClient(async (client) => {
    await client.query(
      `update site_settings set value = $1::jsonb, updated_at = now() where group_key = 'ads'`,
      [snapshot.ads],
    );
    await client.query(
      `update site_settings set value = $1::jsonb, updated_at = now() where group_key = 'consent'`,
      [snapshot.consent],
    );
    await client.query(`delete from ad_units where not (id = any($1::uuid[]))`, [snapshot.unitIds]);
    for (const placement of snapshot.placements) {
      await client.query(
        `update ad_placements set is_enabled = $2, filled_by = $3::"AdProviderKey",
           devices = $4::"AdDevice"[], page_types = $5::"AdPageType"[], updated_at = now()
         where key = $1`,
        [
          placement.key,
          placement.isEnabled,
          placement.filledBy,
          placement.devices,
          placement.pageTypes,
        ],
      );
    }
    for (const provider of snapshot.providers) {
      await client.query(
        `update ad_providers set is_enabled = $2, public_config = $3::jsonb, updated_at = now()
         where key = $1::"AdProviderKey"`,
        [provider.key, provider.isEnabled, provider.publicConfig],
      );
    }
  });
  await refreshAds(request);
  // Read the restored data once, so the website's data cache on disk holds it. Next.js keeps tag
  // revalidations in the server's memory only: the next server started on this build would otherwise serve
  // the last test's configuration (AdSense on, say) from the disk until its lifetime runs out. A `404`
  // (no ads.txt) is not stored, so an old file can stay there: playwright.config.ts empties the data cache
  // before it starts the website.
  await request.get('/');
  await request.get('/ads.txt');
}

/** Merges these values into the `ads` settings group (the emergency switch, test mode, ads.txt…). */
export async function setAdsSettings(values: Record<string, unknown>): Promise<void> {
  await withClient(async (client) => {
    await client.query(
      `update site_settings set value = value || $1::jsonb, updated_at = now() where group_key = 'ads'`,
      [JSON.stringify(values)],
    );
  });
}

/** Merges these values into the `consent` settings group. */
export async function setConsentSettings(values: Record<string, unknown>): Promise<void> {
  await withClient(async (client) => {
    await client.query(
      `update site_settings set value = value || $1::jsonb, updated_at = now() where group_key = 'consent'`,
      [JSON.stringify(values)],
    );
  });
}

/** Switches these placements on and every other placement off. */
export async function enableOnlyPlacements(keys: readonly string[]): Promise<void> {
  await withClient(async (client) => {
    await client.query(
      `update ad_placements set is_enabled = (key = any($1::text[])), updated_at = now()`,
      [keys],
    );
  });
}

/**
 * Turns AdSense on with a publisher id, and fills these placements with one enabled unit each (a placement
 * has at most one unit: an earlier test's unit is reused).
 */
export async function enableAdsense(placementKeys: readonly string[]): Promise<void> {
  await withClient(async (client) => {
    const provider = await client.query<{ id: string }>(
      `update ad_providers set is_enabled = true, public_config = $1::jsonb, updated_at = now()
       where key = 'adsense_display' returning id`,
      [JSON.stringify({ publisherId: TEST_PUBLISHER_ID })],
    );
    const providerId = provider.rows[0]?.id;
    if (providerId === undefined) {
      throw new Error('The adsense_display provider is missing. Run pnpm db:seed.');
    }
    for (const key of placementKeys) {
      const placement = await client.query<{ id: string }>(
        `update ad_placements set filled_by = 'adsense_display', is_enabled = true, updated_at = now()
         where key = $1 returning id`,
        [key],
      );
      await client.query(
        `insert into ad_units (id, provider_id, format, name, provider_unit_id, placement_id, is_enabled, updated_at)
         values ($1, $2, 'DISPLAY', $3, $4, $5, true, now())
         on conflict (placement_id) do update set provider_id = excluded.provider_id,
           provider_unit_id = excluded.provider_unit_id, is_enabled = true, updated_at = now()`,
        [
          uuidV7(),
          providerId,
          `Test unit ${key}`,
          TEST_ADSENSE_UNIT,
          placement.rows[0]?.id ?? null,
        ],
      );
    }
  });
}

/**
 * Makes every cached copy of the ad data stale, as the API does after an ad change or the emergency
 * switch: the API's `ads` reads and public settings, and the website's `ads` and `settings` tags.
 */
export async function refreshAds(request: APIRequestContext): Promise<void> {
  await dropCachedPublicSettings();
  await refreshCaches(request, ['ads', 'settings']);
  await waitForPolicyToFollowSettings(request);
}

/** The test provider's answers on this site, through its cookie (read in test mode only). */
export async function setTestAdOutcomes(
  context: BrowserContext,
  baseURL: string,
  outcomes: Record<string, unknown>,
): Promise<void> {
  await context.addCookies([
    {
      name: 'zappyo_test_ads',
      value: encodeURIComponent(JSON.stringify(outcomes)),
      url: baseURL,
    },
  ]);
}
