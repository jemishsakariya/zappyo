/**
 * P5-BE-02 to P5-BE-05, P5-BE-07 and P5-BE-12 against a real database and Redis: providers (public ids,
 * write-only secrets, the switch, the check), placements, ad units and campaigns through
 * `/v1/admin/ads/...`; what the public ad configuration then lists; the audit entry and the `ads` refresh
 * of every write.
 */
import { randomBytes } from 'node:crypto';

import {
  AdminAdCampaignSchema,
  AdminAdPlacementSchema,
  AdminAdProviderSchema,
  AdminAdsTxtSchema,
  AdminAdUnitSchema,
  AdProviderCheckSchema,
  ErrorBodySchema,
  googleAdsTxtLine,
  listOf,
  PublicAdsConfigSchema,
  PublicSettingsSchema,
  SUPER_ADMIN_ROLE_KEY,
  type AdminAdPlacement,
  type AdminAdProvider,
  type AdProviderKey,
} from '@zappyo/validation';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();

const PUBLISHER = 'ca-pub-1234567890123456';
const HOUR = 60 * 60 * 1000;

let testApp: TestApp;
let admin: SignedInAdmin;

beforeAll(async () => {
  testApp = await buildTestApp({ database: database.client, redis });
  admin = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
});

afterAll(async () => {
  await testApp.close();
});

beforeEach(() => {
  testApp.cacheRefreshes.length = 0;
});

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

function send(method: Method, url: string, payload?: object, as = admin) {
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

function refused(response: Awaited<ReturnType<typeof send>>, status: number, code: string) {
  expect(response.statusCode, response.body).toBe(status);
  return expect(ErrorBodySchema.parse(response.json()).error.code).toBe(code);
}

function dataFrom<Value>(response: Awaited<ReturnType<typeof send>>, schema: z.ZodType<Value>) {
  return z.object({ data: schema }).parse(response.json()).data;
}

function unique(): string {
  return randomBytes(4).toString('hex');
}

async function providers(): Promise<AdminAdProvider[]> {
  return dataFrom(ok(await send('GET', '/v1/admin/ads/providers')), z.array(AdminAdProviderSchema));
}

async function providerOf(key: AdProviderKey): Promise<AdminAdProvider> {
  const found = (await providers()).find((provider) => provider.key === key);
  if (found === undefined) {
    throw new Error(`no provider ${key}`);
  }
  return found;
}

async function patchProvider(key: AdProviderKey, body: object) {
  const provider = await providerOf(key);
  return send('PATCH', `/v1/admin/ads/providers/${provider.id}`, {
    updatedAt: provider.updatedAt,
    ...body,
  });
}

async function placements(): Promise<AdminAdPlacement[]> {
  return dataFrom(
    ok(await send('GET', '/v1/admin/ads/placements')),
    z.array(AdminAdPlacementSchema),
  );
}

async function placementOf(key: string): Promise<AdminAdPlacement> {
  const found = (await placements()).find((placement) => placement.key === key);
  if (found === undefined) {
    throw new Error(`no placement ${key}`);
  }
  return found;
}

async function patchPlacement(key: string, body: object) {
  const placement = await placementOf(key);
  return send('PATCH', `/v1/admin/ads/placements/${placement.id}`, {
    updatedAt: placement.updatedAt,
    ...body,
  });
}

async function publicConfig() {
  const response = ok(await testApp.app.inject({ method: 'GET', url: '/v1/ads/config' }));
  return dataFrom(response, PublicAdsConfigSchema);
}

async function auditActions(entityId: string): Promise<string[]> {
  const rows = await database.client.auditLog.findMany({
    where: { entityId },
    orderBy: { createdAt: 'asc' },
    select: { action: true },
  });
  return rows.map((row) => row.action);
}

async function imageAsset(overrides: { kind?: 'IMAGE' | 'GIF'; status?: 'READY' | 'PROCESSING' }) {
  const prefix = `media/2026/12/${unique()}/`;
  return database.client.mediaAsset.create({
    data: {
      kind: overrides.kind ?? 'IMAGE',
      status: overrides.status ?? 'READY',
      storagePrefix: prefix,
      originalFileName: 'banner.png',
      mimeType: 'image/png',
      sizeBytes: 100n,
      checksumSha256: '',
      width: 728,
      height: 90,
      variants: [
        { format: 'webp', width: 728, height: 90, sizeBytes: 100, key: `${prefix}w728.webp` },
        { format: 'webp', width: 364, height: 45, sizeBytes: 50, key: `${prefix}w364.webp` },
      ],
    },
  });
}

describe('providers', () => {
  it('lists the three seeded providers, off, with what each still needs', async () => {
    const list = await providers();
    expect(list.map((provider) => [provider.key, provider.isEnabled])).toEqual([
      ['internal_promo', false],
      ['adsense_display', false],
      ['h5_games_ads', false],
    ]);
    const adsense = list[1];
    expect(adsense).toMatchObject({
      name: 'AdSense display',
      formats: ['DISPLAY'],
      publicConfig: { publisherId: null },
      secrets: { reportingRefreshToken: { isSet: false } },
      missingFields: ['publisherId'],
      needsApproval: true,
      connectionStatus: 'NOT_CHECKED',
    });
  });

  it('refuses a bad publisher id, an unknown field, an unknown secret and an unknown provider', async () => {
    refused(
      await patchProvider('adsense_display', { publicConfig: { publisherId: 'pub-123' } }),
      400,
      'VALIDATION_ERROR',
    );
    refused(
      await patchProvider('adsense_display', {
        publicConfig: { publisherId: PUBLISHER, script: '<script>alert(1)</script>' },
      }),
      400,
      'VALIDATION_ERROR',
    );
    refused(
      await patchProvider('h5_games_ads', { secrets: { reportingRefreshToken: 'x' } }),
      400,
      'VALIDATION_ERROR',
    );
    refused(
      await patchProvider('adsense_display', { publicConfig: {}, scriptUrl: 'https://x.test' }),
      400,
      'VALIDATION_ERROR',
    );
    const missing = await send(
      'PATCH',
      '/v1/admin/ads/providers/0193e1c4-0000-7000-8000-000000000000',
      { isEnabled: false, updatedAt: '2026-12-16T00:00:00.000Z' },
    );
    refused(missing, 404, 'NOT_FOUND');
    refused(
      await send('PATCH', '/v1/admin/ads/providers/adsense_display', {
        updatedAt: '2026-12-16T00:00:00.000Z',
      }),
      400,
      'VALIDATION_ERROR',
    );
    expect(testApp.cacheRefreshes).toEqual([]);
  });

  it('refuses to switch on a provider with an empty required field, and lists the field', async () => {
    const response = await patchProvider('adsense_display', { isEnabled: true });
    refused(response, 422, 'AD_PROVIDER_INCOMPLETE');
    expect(ErrorBodySchema.parse(response.json()).error.details).toEqual({
      missing: ['publisherId'],
    });
  });

  it('saves the publisher id and switches the provider on, refreshing the ads and the public settings', async () => {
    // Read once, so a stale cached copy of the public settings would show.
    await testApp.app.inject({ method: 'GET', url: '/v1/settings' });
    const saved = dataFrom(
      ok(
        await patchProvider('adsense_display', {
          isEnabled: true,
          publicConfig: { publisherId: PUBLISHER },
        }),
      ),
      AdminAdProviderSchema,
    );
    expect(saved).toMatchObject({
      isEnabled: true,
      publicConfig: { publisherId: PUBLISHER },
      missingFields: [],
    });
    expect(testApp.cacheRefreshes).toEqual([['ads', 'settings']]);
    expect(await auditActions(saved.id)).toEqual(['ads.provider_updated']);
    const settings = dataFrom(
      ok(await testApp.app.inject({ method: 'GET', url: '/v1/settings' })),
      PublicSettingsSchema,
    );
    expect(settings.adSources.providers).toEqual(['adsense_display']);
    expect((await publicConfig()).providers).toEqual([
      { key: 'adsense_display', publisherId: PUBLISHER, adChannelId: null },
    ]);

    // An empty publisher id on a provider that is on is refused too.
    refused(
      await patchProvider('adsense_display', { publicConfig: { publisherId: null } }),
      422,
      'AD_PROVIDER_INCOMPLETE',
    );
    // A save with the `updatedAt` of before is stale.
    refused(
      await send('PATCH', `/v1/admin/ads/providers/${saved.id}`, {
        isEnabled: false,
        updatedAt: '2026-01-01T00:00:00.000Z',
      }),
      409,
      'STALE_UPDATE',
    );
  });

  it('keeps secrets write-only and names, never shows, them in the audit log', async () => {
    const value = `refresh-${unique()}`;
    const saved = dataFrom(
      ok(await patchProvider('adsense_display', { secrets: { reportingRefreshToken: value } })),
      AdminAdProviderSchema,
    );
    expect(saved.secrets).toEqual({ reportingRefreshToken: { isSet: true } });
    expect(JSON.stringify(saved)).not.toContain(value);
    const row = await database.client.adProvider.findUniqueOrThrow({
      where: { id: saved.id },
      select: { secretConfigEncrypted: true },
    });
    expect(row.secretConfigEncrypted).not.toContain(value);
    const audit = await database.client.auditLog.findFirstOrThrow({
      where: { entityId: saved.id },
      orderBy: { createdAt: 'desc' },
      select: { details: true },
    });
    expect(JSON.stringify(audit.details)).not.toContain(value);
    expect(audit.details).toMatchObject({
      encryptedFields: { set: ['reportingRefreshToken'], cleared: [] },
    });

    const cleared = dataFrom(
      ok(await patchProvider('adsense_display', { secrets: { reportingRefreshToken: null } })),
      AdminAdProviderSchema,
    );
    expect(cleared.secrets).toEqual({ reportingRefreshToken: { isSet: false } });
  });

  it('checks what it can without the provider’s API, and stores the result', async () => {
    const adsense = await providerOf('adsense_display');
    const problem = dataFrom(
      ok(await send('POST', `/v1/admin/ads/providers/${adsense.id}/test-connection`)),
      AdProviderCheckSchema,
    );
    expect(problem.connectionStatus).toBe('PROBLEM');
    expect(problem.connectionMessage).toContain(googleAdsTxtLine(PUBLISHER));

    const adsTxt = dataFrom(ok(await send('GET', '/v1/admin/ads/ads-txt')), AdminAdsTxtSchema);
    expect(adsTxt.suggestedLines).toEqual([googleAdsTxtLine(PUBLISHER)]);
    ok(
      await send('PUT', '/v1/admin/ads/ads-txt', {
        content: adsTxt.suggestedLines.join('\n'),
        updatedAt: adsTxt.updatedAt,
      }),
    );
    testApp.cacheRefreshes.length = 0;
    const passed = dataFrom(
      ok(await send('POST', `/v1/admin/ads/providers/${adsense.id}/test-connection`)),
      AdProviderCheckSchema,
    );
    expect(passed.connectionStatus).toBe('OK');
    // A check changes no configuration: nothing public is refreshed and the form's updatedAt still holds.
    expect(testApp.cacheRefreshes).toEqual([]);
    const after = await providerOf('adsense_display');
    expect(after).toMatchObject({ connectionStatus: 'OK', updatedAt: adsense.updatedAt });
    expect(after.lastCheckedAt).toBe(passed.lastCheckedAt);
    expect((await auditActions(adsense.id)).at(-1)).toBe('ads.provider_checked');

    const h5 = await providerOf('h5_games_ads');
    const noId = dataFrom(
      ok(await send('POST', `/v1/admin/ads/providers/${h5.id}/test-connection`)),
      AdProviderCheckSchema,
    );
    expect(noId).toMatchObject({
      connectionStatus: 'PROBLEM',
      connectionMessage: 'Enter the publisher id first.',
    });
    // New ids forget the last check.
    const saved = dataFrom(
      ok(
        await patchProvider('h5_games_ads', {
          publicConfig: { publisherId: PUBLISHER, adChannelId: '1234' },
        }),
      ),
      AdminAdProviderSchema,
    );
    expect(saved.connectionStatus).toBe('NOT_CHECKED');
    const h5Check = dataFrom(
      ok(await send('POST', `/v1/admin/ads/providers/${h5.id}/test-connection`)),
      AdProviderCheckSchema,
    );
    expect(h5Check.connectionStatus).toBe('OK');
    expect(h5Check.connectionMessage).toContain('cannot be checked here');
  });
});

describe('placements', () => {
  it('lists the six system placements with the page types each may show on', async () => {
    const list = await placements();
    expect(list.map((placement) => placement.key)).toEqual([
      'home_leaderboard',
      'category_infeed',
      'game_below_player',
      'game_sidebar',
      'blog_list_infeed',
      'blog_post_bottom',
    ]);
    expect(list.every((placement) => placement.isSystem && !placement.isEnabled)).toBe(true);
    expect(list[1]?.allowedPageTypes).toEqual([
      'category',
      'tag',
      'collection',
      'games_list',
      'search',
    ]);
  });

  it('lets a system placement narrow its page types, never widen them', async () => {
    const narrowed = dataFrom(
      ok(await patchPlacement('category_infeed', { pageTypes: ['category', 'tag'] })),
      AdminAdPlacementSchema,
    );
    expect(narrowed.pageTypes).toEqual(['category', 'tag']);
    expect(testApp.cacheRefreshes).toEqual([['ads']]);
    expect(await auditActions(narrowed.id)).toEqual(['ads.placement_updated']);
    refused(
      await patchPlacement('category_infeed', { pageTypes: ['category', 'game'] }),
      400,
      'VALIDATION_ERROR',
    );
    refused(
      await patchPlacement('category_infeed', { filledBy: 'h5_games_ads' }),
      400,
      'VALIDATION_ERROR',
    );
    refused(
      await send('PATCH', `/v1/admin/ads/placements/${narrowed.id}`, {
        isEnabled: true,
        updatedAt: '2026-01-01T00:00:00.000Z',
      }),
      409,
      'STALE_UPDATE',
    );
  });

  it('never deletes a system placement', async () => {
    const placement = await placementOf('game_sidebar');
    refused(
      await send('DELETE', `/v1/admin/ads/placements/${placement.id}`),
      422,
      'SYSTEM_PLACEMENT',
    );
    await placementOf('game_sidebar');
  });

  it('adds a homepage placement, keeps its key unique and deletes it', async () => {
    const body = {
      key: `home_extra_${unique()}`,
      name: 'Homepage extra',
      devices: ['DESKTOP'],
      sizes: { desktop: { width: 970, height: 250 }, phone: { width: 300, height: 250 } },
      filledBy: 'internal_promo',
    };
    const created = dataFrom(
      ok(await send('POST', '/v1/admin/ads/placements', body), 201),
      AdminAdPlacementSchema,
    );
    expect(created).toMatchObject({
      isSystem: false,
      pageTypes: ['home'],
      allowedPageTypes: ['home'],
      isEnabled: false,
      filledBy: 'internal_promo',
      sortOrder: 6,
    });
    refused(await send('POST', '/v1/admin/ads/placements', body), 409, 'ALREADY_EXISTS');
    refused(
      await send('POST', '/v1/admin/ads/placements', { ...body, key: 'Not A Key' }),
      400,
      'VALIDATION_ERROR',
    );
    refused(
      await send('POST', '/v1/admin/ads/placements', {
        ...body,
        key: `other_${unique()}`,
        filledBy: 'h5_games_ads',
      }),
      400,
      'VALIDATION_ERROR',
    );
    refused(
      await send('POST', '/v1/admin/ads/placements', {
        ...body,
        key: `other_${unique()}`,
        sizes: { desktop: { width: 0, height: 90 }, phone: { width: 300, height: 250 } },
      }),
      400,
      'VALIDATION_ERROR',
    );
    refused(
      await patchPlacement(created.key, { pageTypes: ['home', 'game'] }),
      400,
      'VALIDATION_ERROR',
    );
    testApp.cacheRefreshes.length = 0;
    ok(await send('DELETE', `/v1/admin/ads/placements/${created.id}`), 204);
    expect(testApp.cacheRefreshes).toEqual([['ads']]);
    expect(await auditActions(created.id)).toEqual([
      'ads.placement_created',
      'ads.placement_deleted',
    ]);
    refused(await send('DELETE', `/v1/admin/ads/placements/${created.id}`), 404, 'NOT_FOUND');
  });
});

describe('ad units', () => {
  it('links an AdSense unit to a placement, one unit per placement', async () => {
    const placement = await placementOf('game_below_player');
    const unit = dataFrom(
      ok(
        await send('POST', '/v1/admin/ads/units', {
          provider: 'adsense_display',
          format: 'DISPLAY',
          name: 'Below the player',
          providerUnitId: '1234567890',
          placementId: placement.id,
        }),
        201,
      ),
      AdminAdUnitSchema,
    );
    expect(unit).toMatchObject({
      provider: 'adsense_display',
      format: 'DISPLAY',
      providerUnitId: '1234567890',
      placement: { id: placement.id, key: 'game_below_player' },
      isEnabled: true,
    });
    expect(testApp.cacheRefreshes).toEqual([['ads']]);
    expect((await placementOf('game_below_player')).unit).toMatchObject({ id: unit.id });
    refused(
      await send('POST', '/v1/admin/ads/units', {
        provider: 'adsense_display',
        format: 'DISPLAY',
        name: 'Second',
        providerUnitId: '1234567891',
        placementId: placement.id,
      }),
      409,
      'PLACEMENT_HAS_UNIT',
    );
  });

  it.each([
    [
      'a rewarded unit on a provider without rewarded ads',
      { provider: 'adsense_display', format: 'REWARDED', providerUnitId: '1234567890' },
    ],
    ['a unit for internal promotions', { provider: 'internal_promo', format: 'DISPLAY' }],
    ['a display unit on H5 Games Ads', { provider: 'h5_games_ads', format: 'DISPLAY' }],
    [
      'an AdSense unit id that is not 10 digits',
      { provider: 'adsense_display', format: 'DISPLAY', providerUnitId: '12345' },
    ],
    [
      'an H5 Games Ads unit with a unit id',
      { provider: 'h5_games_ads', format: 'REWARDED', providerUnitId: '1234567890' },
    ],
    ['an unknown provider', { provider: 'ad_manager', format: 'DISPLAY' }],
  ])('refuses %s', async (_name, body) => {
    refused(
      await send('POST', '/v1/admin/ads/units', { name: 'Unit', ...body }),
      400,
      'VALIDATION_ERROR',
    );
  });

  it('refuses an in-game unit in a placement, and keeps one without', async () => {
    const placement = await placementOf('game_sidebar');
    refused(
      await send('POST', '/v1/admin/ads/units', {
        provider: 'h5_games_ads',
        format: 'INTERSTITIAL',
        name: 'Breaks',
        placementId: placement.id,
      }),
      400,
      'VALIDATION_ERROR',
    );
    const unit = dataFrom(
      ok(
        await send('POST', '/v1/admin/ads/units', {
          provider: 'h5_games_ads',
          format: 'REWARDED',
          name: 'Rewarded',
        }),
        201,
      ),
      AdminAdUnitSchema,
    );
    expect(unit.placement).toBeNull();
    const renamed = dataFrom(
      ok(
        await send('PATCH', `/v1/admin/ads/units/${unit.id}`, {
          name: 'Rewarded breaks',
          updatedAt: unit.updatedAt,
        }),
      ),
      AdminAdUnitSchema,
    );
    expect(renamed.name).toBe('Rewarded breaks');
    refused(
      await send('PATCH', `/v1/admin/ads/units/${unit.id}`, {
        placementId: placement.id,
        updatedAt: renamed.updatedAt,
      }),
      400,
      'VALIDATION_ERROR',
    );
    refused(
      await send('PATCH', `/v1/admin/ads/units/${unit.id}`, {
        name: 'Late',
        updatedAt: unit.updatedAt,
      }),
      409,
      'STALE_UPDATE',
    );
    testApp.cacheRefreshes.length = 0;
    ok(await send('DELETE', `/v1/admin/ads/units/${unit.id}`), 204);
    expect(testApp.cacheRefreshes).toEqual([['ads']]);
    expect(await auditActions(unit.id)).toEqual([
      'ads.unit_created',
      'ads.unit_updated',
      'ads.unit_deleted',
    ]);
  });
});

describe('campaigns', () => {
  async function campaignBody(overrides: object = {}) {
    const image = await imageAsset({});
    const placement = await placementOf('home_leaderboard');
    return {
      kind: 'PROMO',
      name: `Promo ${unique()}`,
      imageMediaId: image.id,
      targetUrl: '/games/rocket-run',
      altText: 'Play Rocket Run',
      startsAt: new Date(Date.now() - HOUR).toISOString(),
      endsAt: new Date(Date.now() + 24 * HOUR).toISOString(),
      priority: 10,
      isEnabled: true,
      placementIds: [placement.id],
      ...overrides,
    };
  }

  it('creates, replaces and deletes a campaign', async () => {
    const body = await campaignBody();
    const created = dataFrom(
      ok(await send('POST', '/v1/admin/ads/campaigns', body), 201),
      AdminAdCampaignSchema,
    );
    expect(created).toMatchObject({
      kind: 'PROMO',
      status: 'RUNNING',
      targetUrl: '/games/rocket-run',
      placements: [{ key: 'home_leaderboard' }],
    });
    expect(created.image?.url).toContain('w728.webp');
    expect(testApp.cacheRefreshes).toEqual([['ads']]);
    expect((await placementOf('home_leaderboard')).runningCampaigns).toBe(1);

    const sidebar = await placementOf('game_sidebar');
    const replaced = dataFrom(
      ok(
        await send('PUT', `/v1/admin/ads/campaigns/${created.id}`, {
          ...body,
          kind: 'SPONSOR',
          targetUrl: 'https://sponsor.example.com/offer',
          startsAt: new Date(Date.now() + HOUR).toISOString(),
          placementIds: [sidebar.id],
          updatedAt: created.updatedAt,
        }),
      ),
      AdminAdCampaignSchema,
    );
    expect(replaced).toMatchObject({
      kind: 'SPONSOR',
      status: 'SCHEDULED',
      placements: [{ key: 'game_sidebar' }],
    });
    refused(
      await send('PUT', `/v1/admin/ads/campaigns/${created.id}`, {
        ...body,
        updatedAt: created.updatedAt,
      }),
      409,
      'STALE_UPDATE',
    );

    // The media library refuses to delete an image a campaign uses.
    const mediaDelete = await send('DELETE', `/v1/admin/media/${body.imageMediaId}`);
    refused(mediaDelete, 422, 'MEDIA_IN_USE');
    expect(JSON.stringify(ErrorBodySchema.parse(mediaDelete.json()).error.details)).toContain(
      'AD_CAMPAIGN',
    );

    ok(await send('DELETE', `/v1/admin/ads/campaigns/${created.id}`), 204);
    expect(await auditActions(created.id)).toEqual([
      'ads.campaign_created',
      'ads.campaign_updated',
      'ads.campaign_deleted',
    ]);
    refused(await send('GET', `/v1/admin/ads/campaigns/${created.id}`), 404, 'NOT_FOUND');
  });

  it('refuses an unready image, a GIF, a plain http link, an end before the start and an unknown placement', async () => {
    const processing = await imageAsset({ status: 'PROCESSING' });
    const gif = await imageAsset({ kind: 'GIF' });
    const bodies = [
      await campaignBody({ imageMediaId: processing.id }),
      await campaignBody({ imageMediaId: gif.id }),
      await campaignBody({ targetUrl: 'http://example.com' }),
      await campaignBody({ targetUrl: '//evil.example.com' }),
      await campaignBody({ targetUrl: 'javascript:alert(1)' }),
      await campaignBody({
        startsAt: '2026-12-20T00:00:00.000Z',
        endsAt: '2026-12-19T00:00:00.000Z',
      }),
      await campaignBody({ placementIds: ['0193e1c4-0000-7000-8000-000000000000'] }),
      await campaignBody({ placementIds: [] }),
    ];
    for (const body of bodies) {
      refused(await send('POST', '/v1/admin/ads/campaigns', body), 400, 'VALIDATION_ERROR');
    }
    expect(testApp.cacheRefreshes).toEqual([]);
  });

  it('lists campaigns by status, newest start first', async () => {
    const now = Date.now();
    const running = await campaignBody({ name: 'Running', startsAt: new Date(now - HOUR) });
    const ended = await campaignBody({
      name: 'Ended',
      startsAt: new Date(now - 3 * HOUR).toISOString(),
      endsAt: new Date(now - 2 * HOUR).toISOString(),
    });
    const off = await campaignBody({ name: 'Off', isEnabled: false });
    for (const body of [running, ended, off]) {
      ok(
        await send('POST', '/v1/admin/ads/campaigns', {
          ...body,
          startsAt: new Date(body.startsAt).toISOString(),
        }),
        201,
      );
    }
    const page = listOf(AdminAdCampaignSchema).parse(
      ok(await send('GET', '/v1/admin/ads/campaigns?status=ENDED')).json(),
    );
    expect(page.data.map((campaign) => campaign.name)).toEqual(['Ended']);
    expect(page.meta.total).toBe(1);
    const all = listOf(AdminAdCampaignSchema).parse(
      ok(await send('GET', '/v1/admin/ads/campaigns?pageSize=10')).json(),
    );
    const names = all.data.map((campaign) => campaign.name);
    expect(names.indexOf('Ended')).toBeGreaterThan(names.indexOf('Running'));
    expect(all.data.find((campaign) => campaign.name === 'Off')?.status).toBe('OFF');
    refused(await send('GET', '/v1/admin/ads/campaigns?status=LIVE'), 400, 'VALIDATION_ERROR');
    refused(
      await send('GET', '/v1/admin/ads/campaigns?sort=-imageMediaId'),
      400,
      'VALIDATION_ERROR',
    );
  });
});

describe('the public ad configuration', () => {
  /** Every provider off with no ids, every placement off, no unit, no campaign. */
  async function resetAds() {
    await database.client.adCampaign.deleteMany();
    await database.client.adUnit.deleteMany();
    await database.client.adPlacement.updateMany({ data: { isEnabled: false, filledBy: null } });
    for (const key of ['internal_promo', 'adsense_display', 'h5_games_ads'] as const) {
      await database.client.adProvider.update({
        where: { key },
        data: { isEnabled: false },
      });
    }
    // Through the API, so the cached configuration is refreshed.
    const leaderboard = await placementOf('home_leaderboard');
    ok(
      await send('PATCH', `/v1/admin/ads/placements/${leaderboard.id}`, {
        isEnabled: false,
        updatedAt: leaderboard.updatedAt,
      }),
    );
  }

  beforeEach(async () => {
    await resetAds();
  });

  it('lists an AdSense placement only while its provider is on and its unit is enabled', async () => {
    ok(await patchProvider('adsense_display', { isEnabled: true }));
    ok(await patchPlacement('game_below_player', { isEnabled: true, filledBy: 'adsense_display' }));
    expect((await publicConfig()).placements).toEqual([]);
    const placement = await placementOf('game_below_player');
    const unit = dataFrom(
      ok(
        await send('POST', '/v1/admin/ads/units', {
          provider: 'adsense_display',
          format: 'DISPLAY',
          name: 'Below the player',
          providerUnitId: '1234567890',
          placementId: placement.id,
        }),
        201,
      ),
      AdminAdUnitSchema,
    );
    expect((await publicConfig()).placements).toEqual([
      {
        key: 'game_below_player',
        pageTypes: ['game'],
        devices: ['DESKTOP', 'PHONE'],
        sizes: { desktop: { width: 728, height: 90 }, phone: { width: 320, height: 100 } },
        filledBy: 'adsense_display',
        unitId: '1234567890',
        campaigns: [],
      },
    ]);
    // A unit of a provider that is off is not in the configuration.
    ok(await patchProvider('adsense_display', { isEnabled: false }));
    expect((await publicConfig()).placements).toEqual([]);
    ok(await patchProvider('adsense_display', { isEnabled: true }));
    ok(
      await send('PATCH', `/v1/admin/ads/units/${unit.id}`, {
        isEnabled: false,
        updatedAt: unit.updatedAt,
      }),
    );
    expect((await publicConfig()).placements).toEqual([]);
  });

  it('fills an internal placement with the campaigns that have not ended, highest priority first', async () => {
    ok(await patchProvider('internal_promo', { isEnabled: true }));
    ok(await patchPlacement('home_leaderboard', { isEnabled: true, filledBy: 'internal_promo' }));
    const placement = await placementOf('home_leaderboard');
    const now = Date.now();
    const create = async (name: string, priority: number, startsAt: number, endsAt: number) => {
      const image = await imageAsset({});
      ok(
        await send('POST', '/v1/admin/ads/campaigns', {
          kind: 'PROMO',
          name,
          imageMediaId: image.id,
          targetUrl: '/games/rocket-run',
          altText: name,
          startsAt: new Date(startsAt).toISOString(),
          endsAt: new Date(endsAt).toISOString(),
          priority,
          isEnabled: true,
          placementIds: [placement.id],
        }),
        201,
      );
    };
    await create('Low', 1, now - HOUR, now + HOUR);
    await create('High', 90, now - HOUR, now + HOUR);
    await create('Over', 99, now - 3 * HOUR, now - 2 * HOUR);
    await create('Soon', 50, now + HOUR, now + 2 * HOUR);
    const [listed] = (await publicConfig()).placements;
    expect(listed?.campaigns.map((campaign) => campaign.altText)).toEqual(['High', 'Soon', 'Low']);
    expect(listed?.campaigns[0]?.imageUrl).toMatch(/^https:\/\/.+\/w728\.webp$/);
    expect(listed?.campaigns[0]).toMatchObject({ imageWidth: 728, imageHeight: 90 });
  });

  it('lists every enabled placement in test mode and offers both in-game formats', async () => {
    ok(await patchPlacement('blog_post_bottom', { isEnabled: true }));
    expect((await publicConfig()).placements).toEqual([]);
    await database.client.siteSetting.update({
      where: { groupKey: 'ads' },
      data: { value: { adsEnabled: true, testMode: true } },
    });
    // The stored group keeps its other fields as defaults; a change through the API clears the cache.
    ok(await patchPlacement('blog_list_infeed', { isEnabled: true }));
    const config = await publicConfig();
    expect(config.testMode).toBe(true);
    expect(config.placements.map((placement) => placement.key)).toEqual([
      'blog_list_infeed',
      'blog_post_bottom',
    ]);
    expect(config.inGame).toMatchObject({
      formats: ['INTERSTITIAL', 'REWARDED'],
      provider: null,
    });
    await database.client.siteSetting.update({
      where: { groupKey: 'ads' },
      data: { value: { adsEnabled: true, testMode: false } },
    });
  });

  it('offers the in-game formats of the enabled H5 Games Ads units', async () => {
    ok(
      await patchProvider('h5_games_ads', {
        isEnabled: true,
        publicConfig: { publisherId: PUBLISHER, adChannelId: null },
      }),
    );
    expect((await publicConfig()).inGame.formats).toEqual([]);
    ok(
      await send('POST', '/v1/admin/ads/units', {
        provider: 'h5_games_ads',
        format: 'INTERSTITIAL',
        name: 'Breaks',
      }),
      201,
    );
    expect((await publicConfig()).inGame).toMatchObject({
      formats: ['INTERSTITIAL'],
      provider: 'h5_games_ads',
    });
  });
});
