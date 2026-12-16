/**
 * P5-BE-10 and P5-BE-09 against a real database: the ad report's honest empty state, its filters and
 * breakdowns over stored provider snapshots; a game's ads switch, who may read and change it, the stale
 * check, the audit entry and the refresh of the game's page.
 */
import { randomBytes } from 'node:crypto';

import {
  AdminGameAdsSchema,
  AdReportSchema,
  ErrorBodySchema,
  PublicGameSchema,
  SUPER_ADMIN_ROLE_KEY,
  type AdReport,
} from '@zappyo/validation';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { createReadyGame } from '#test/helpers/factories/index.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');

let testApp: TestApp;
let admin: SignedInAdmin;

beforeAll(async () => {
  testApp = await buildTestApp({ database: database.client, redis, environment: STORAGE_ENV });
  admin = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
});

afterAll(async () => {
  await testApp.close();
});

beforeEach(() => {
  testApp.cacheRefreshes.length = 0;
});

function send(method: 'GET' | 'POST' | 'PUT', url: string, payload?: object, as = admin) {
  return testApp.app.inject({
    method,
    url,
    cookies: as.cookies,
    headers: method === 'GET' ? {} : as.writeHeaders,
    ...(payload === undefined ? {} : { payload }),
  });
}

function ok(response: Awaited<ReturnType<typeof send>>, status = 200) {
  expect(response.statusCode, response.body).toBe(status);
  return response;
}

function dataFrom<Value>(response: Awaited<ReturnType<typeof send>>, schema: z.ZodType<Value>) {
  return z.object({ data: schema }).parse(response.json()).data;
}

async function report(query: string): Promise<AdReport> {
  return dataFrom(ok(await send('GET', `/v1/admin/ads/reports?${query}`)), AdReportSchema);
}

describe('the ad report', () => {
  const GAME_ID = '0193e1c4-0000-7000-8000-00000000aaaa';

  it('waits for the providers, with zero totals, while no report was ever stored', async () => {
    const empty = await report('from=2026-12-01&to=2026-12-15');
    expect(empty).toEqual({
      status: 'WAITING_FOR_PROVIDER_APPROVAL',
      providers: [],
      currency: null,
      breakdown: 'date',
      totals: {
        adRequests: 0,
        impressions: 0,
        clicks: 0,
        estimatedEarningsMicros: 0,
        fillRate: null,
        clickThroughRate: null,
        cpmMicros: null,
        rpmMicros: null,
      },
      rows: [],
    });
  });

  it('sums the stored provider numbers by each breakdown, with the filters', async () => {
    const snapshot = (
      date: string,
      placementKey: string,
      device: string,
      country: string,
      counts: [number, number, number, number],
      gameId: string | null = null,
    ) => ({
      providerKey: 'adsense_display' as const,
      reportDate: new Date(`${date}T00:00:00.000Z`),
      placementKey,
      gameId,
      device,
      country,
      dimensionKey: `${placementKey}|${gameId ?? ''}|${device}|${country}`,
      adRequests: BigInt(counts[0]),
      impressions: BigInt(counts[1]),
      clicks: BigInt(counts[2]),
      estimatedEarningsMicros: BigInt(counts[3]),
    });
    await database.client.adReportingSnapshot.createMany({
      data: [
        snapshot(
          '2026-12-01',
          'game_below_player',
          'DESKTOP',
          'US',
          [100, 80, 4, 400_000],
          GAME_ID,
        ),
        snapshot('2026-12-01', 'game_sidebar', 'PHONE', 'GB', [50, 40, 0, 100_000]),
        snapshot('2026-12-02', 'game_below_player', 'PHONE', 'US', [10, 0, 0, 0], GAME_ID),
        // Outside the dates asked for.
        snapshot('2026-11-30', 'game_below_player', 'DESKTOP', 'US', [999, 999, 999, 999]),
      ],
    });

    const byDate = await report('from=2026-12-01&to=2026-12-15');
    expect(byDate.status).toBe('READY');
    expect(byDate.providers).toEqual(['adsense_display']);
    expect(byDate.currency).toBe('USD');
    expect(byDate.totals).toEqual({
      adRequests: 160,
      impressions: 120,
      clicks: 4,
      estimatedEarningsMicros: 500_000,
      fillRate: 0.75,
      clickThroughRate: 4 / 120,
      cpmMicros: (500_000 * 1000) / 120,
      rpmMicros: (500_000 * 1000) / 160,
    });
    expect(byDate.rows.map((row) => [row.key, row.adRequests])).toEqual([
      ['2026-12-01', 150],
      ['2026-12-02', 10],
    ]);
    // A day with requests but no impression: the rates divided by zero are null, never made up.
    expect(byDate.rows[1]).toMatchObject({ fillRate: 0, clickThroughRate: null, cpmMicros: null });

    const byPlacement = await report('from=2026-12-01&to=2026-12-15&breakdown=placement');
    expect(byPlacement.rows.map((row) => [row.key, row.impressions])).toEqual([
      ['game_below_player', 80],
      ['game_sidebar', 40],
    ]);
    const byGame = await report('from=2026-12-01&to=2026-12-15&breakdown=game');
    expect(byGame.rows.map((row) => [row.key, row.adRequests])).toEqual([
      ['', 50],
      [GAME_ID, 110],
    ]);
    const byCountry = await report('from=2026-12-01&to=2026-12-15&breakdown=country&device=PHONE');
    expect(byCountry.rows.map((row) => [row.key, row.adRequests])).toEqual([
      ['GB', 50],
      ['US', 10],
    ]);
    const filtered = await report(
      `from=2026-12-01&to=2026-12-15&breakdown=device&placement=game_below_player&gameId=${GAME_ID}&country=US&provider=adsense_display`,
    );
    expect(filtered.rows.map((row) => [row.key, row.adRequests])).toEqual([
      ['DESKTOP', 100],
      ['PHONE', 10],
    ]);

    // Reports exist, so a query that matches none is ready and empty.
    const none = await report('from=2026-12-01&to=2026-12-15&provider=h5_games_ads');
    expect(none).toMatchObject({ status: 'READY', providers: [], rows: [], currency: null });
    expect(none.totals.adRequests).toBe(0);
  });

  it.each([
    ['a start after the end', 'from=2026-12-15&to=2026-12-01'],
    ['more than 366 days', 'from=2025-01-01&to=2026-12-01'],
    ['an unknown breakdown', 'from=2026-12-01&to=2026-12-15&breakdown=browser'],
    ['a country that is not a code', 'from=2026-12-01&to=2026-12-15&country=USA'],
    ['no dates', 'breakdown=date'],
  ])('refuses %s', async (_name, query) => {
    const response = await send('GET', `/v1/admin/ads/reports?${query}`);
    expect(response.statusCode).toBe(400);
  });
});

describe('a game’s ads switch', () => {
  async function publishedGame() {
    const category = await database.client.category.create({
      data: { slug: `ads-${randomBytes(4).toString('hex')}`, name: 'Arcade' },
    });
    const game = await createReadyGame(database.client, {
      adminUserId: admin.adminUserId,
      categoryId: category.id,
    });
    ok(await send('POST', `/v1/admin/games/${game.id}/publish`));
    testApp.cacheRefreshes.length = 0;
    return game;
  }

  it('turns ads off for one game, as a game edit', async () => {
    const game = await publishedGame();
    const before = dataFrom(
      ok(await send('GET', `/v1/admin/games/${game.id}/ads`)),
      AdminGameAdsSchema,
    );
    expect(before).toMatchObject({
      isAdsEnabled: true,
      capabilities: { interstitial: false, rewarded: false },
      ageClassification: 'ALL_AGES',
    });
    const saved = dataFrom(
      ok(
        await send('PUT', `/v1/admin/games/${game.id}/ads`, {
          isAdsEnabled: false,
          updatedAt: before.updatedAt,
        }),
      ),
      AdminGameAdsSchema,
    );
    expect(saved.isAdsEnabled).toBe(false);
    expect(saved.updatedAt).not.toBe(before.updatedAt);
    expect(testApp.cacheRefreshes).toEqual([[`game:${game.slug}`]]);
    const audit = await database.client.auditLog.findFirstOrThrow({
      where: { entityId: game.id, action: 'games.ads_updated' },
      select: { details: true },
    });
    expect(audit.details).toEqual({
      before: { isAdsEnabled: true },
      after: { isAdsEnabled: false },
    });
    const publicGame = dataFrom(
      ok(await testApp.app.inject({ method: 'GET', url: `/v1/games/${game.slug}` })),
      PublicGameSchema,
    );
    expect(publicGame.isAdsEnabled).toBe(false);

    const stale = await send('PUT', `/v1/admin/games/${game.id}/ads`, {
      isAdsEnabled: true,
      updatedAt: before.updatedAt,
    });
    expect(stale.statusCode).toBe(409);
    expect(ErrorBodySchema.parse(stale.json()).error.code).toBe('STALE_UPDATE');
    const missing = await send('GET', '/v1/admin/games/0193e1c4-0000-7000-8000-000000000000/ads');
    expect(missing.statusCode).toBe(404);
  });

  it('shows the ad capabilities the game asks for', async () => {
    const game = await publishedGame();
    await database.client.gameRuntimeConfig.update({
      where: { gameId: game.id },
      data: { sdkCapabilities: ['ADS_REWARDED', 'PROGRESS'] },
    });
    const ads = dataFrom(
      ok(await send('GET', `/v1/admin/games/${game.id}/ads`)),
      AdminGameAdsSchema,
    );
    expect(ads.capabilities).toEqual({ interstitial: false, rewarded: true });
  });

  it('opens reading to ads.view or games.view and saving to ads.manage or games.edit', async () => {
    const game = await publishedGame();
    const url = `/v1/admin/games/${game.id}/ads`;
    const save = async (as: SignedInAdmin) => {
      const current = dataFrom(ok(await send('GET', url)), AdminGameAdsSchema);
      return send('PUT', url, { isAdsEnabled: true, updatedAt: current.updatedAt }, as);
    };
    const adsViewer = await loginAsAdmin(database.client, { permissions: ['ads.view'] });
    const gamesViewer = await loginAsAdmin(database.client, { permissions: ['games.view'] });
    const adsManager = await loginAsAdmin(database.client, { permissions: ['ads.manage'] });
    const gameEditor = await loginAsAdmin(database.client, { permissions: ['games.edit'] });
    const other = await loginAsAdmin(database.client, { permissions: ['pages.manage'] });

    ok(await send('GET', url, undefined, adsViewer));
    ok(await send('GET', url, undefined, gamesViewer));
    expect((await send('GET', url, undefined, other)).statusCode).toBe(403);

    ok(await save(adsManager));
    ok(await save(gameEditor));
    expect((await save(adsViewer)).statusCode).toBe(403);
    expect((await save(gamesViewer)).statusCode).toBe(403);
    expect((await save(other)).statusCode).toBe(403);
  });
});
