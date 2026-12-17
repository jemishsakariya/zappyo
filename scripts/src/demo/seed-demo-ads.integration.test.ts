/**
 * The demo seed's ad step (decision 0027 point 12): test mode on and the six system placements enabled, only
 * while no ads settings were ever saved. Runs on the local database inside a transaction that is always
 * rolled back, so nothing it does stays. Needs the migrations and the seed (`pnpm run setup`).
 */
import { SYSTEM_AD_PLACEMENT_KEYS } from '@zappyo/validation';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { readServicesEnv } from '../lib/env.js';
import { ensureTestAds, type DemoSeedReport } from './seed-demo.js';

const env = readServicesEnv();
const client = new pg.Client({ connectionString: env.DATABASE_URL });

function emptyReport(): DemoSeedReport {
  return { categoriesCreated: [], gamesCreated: [], adPlacementsEnabled: [], blogPostsCreated: [] };
}

async function enabledSystemPlacements(): Promise<string[]> {
  const result = await client.query<{ key: string }>(
    'select key from ad_placements where is_system and is_enabled order by key',
  );
  return result.rows.map((row) => row.key);
}

describe('ensureTestAds', () => {
  beforeAll(() => client.connect());
  afterAll(() => client.end());
  beforeEach(async () => {
    await client.query('begin');
    // As a fresh database: no ads settings saved and every system placement off.
    await client.query("delete from site_settings where group_key = 'ads'");
    await client.query('update ad_placements set is_enabled = false where is_system');
  });
  afterEach(() => client.query('rollback'));

  it('turns test mode on and enables the six system placements on a fresh database', async () => {
    const report = emptyReport();

    await ensureTestAds(client, report);

    const saved = await client.query<{ value: unknown }>(
      "select value from site_settings where group_key = 'ads'",
    );
    expect(saved.rows).toEqual([{ value: { testMode: true } }]);
    const systemKeys = [...SYSTEM_AD_PLACEMENT_KEYS].sort();
    expect(await enabledSystemPlacements()).toEqual(systemKeys);
    expect(report.adPlacementsEnabled).toEqual(systemKeys);
  });

  it('leaves the ad settings alone once an admin saved them', async () => {
    await client.query(
      `insert into site_settings (id, group_key, value, updated_at)
       values (gen_random_uuid(), 'ads', '{"testMode": false}', now())`,
    );
    const report = emptyReport();

    await ensureTestAds(client, report);

    const saved = await client.query<{ value: unknown }>(
      "select value from site_settings where group_key = 'ads'",
    );
    expect(saved.rows).toEqual([{ value: { testMode: false } }]);
    expect(await enabledSystemPlacements()).toEqual([]);
    expect(report.adPlacementsEnabled).toEqual([]);
  });

  it('changes nothing on a second run', async () => {
    await ensureTestAds(client, emptyReport());
    await client.query("update ad_placements set is_enabled = false where key = 'game_sidebar'");
    const report = emptyReport();

    await ensureTestAds(client, report);

    expect(report.adPlacementsEnabled).toEqual([]);
    expect(await enabledSystemPlacements()).not.toContain('game_sidebar');
  });
});
