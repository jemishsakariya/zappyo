/**
 * P5-BE-06, P5-BE-08 and P5-BE-12 against a real database and Redis: the ad settings, the emergency
 * switch, the consent settings and `ads.txt` through `/v1/admin/ads/...`; the public ad configuration and
 * `ads.txt` (cached, refreshed by every change, closed in maintenance mode); the audit entries and cache tags
 * of each write; who may read and who may write.
 */
import {
  ADS_OFF_CONFIG,
  AdminAdsSettingsSchema,
  AdminAdsTxtSchema,
  AdminConsentSettingsSchema,
  AdsOverviewSchema,
  AdsSettingsSchema,
  AdsStatusSchema,
  dataOf,
  ErrorBodySchema,
  googleAdsTxtLine,
  PublicAdsConfigSchema,
  PublicSettingsSchema,
  SettingsGroupSchema,
  SUPER_ADMIN_ROLE_KEY,
} from '@zappyo/validation';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { forgetCachedReads } from '#test/helpers/cached-reads.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();

const PUBLISHER = 'ca-pub-1234567890123456';
const GOOGLE_LINE = googleAdsTxtLine(PUBLISHER);
/** A date for bodies that never reach the service. */
const SOME_DATE = '2026-12-16T00:00:00.000Z';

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

function errorOf(response: Awaited<ReturnType<typeof send>>) {
  return ErrorBodySchema.parse(response.json()).error;
}

async function read<Value>(url: string, schema: z.ZodType<Value>, as = admin): Promise<Value> {
  return z.object({ data: schema }).parse(ok(await send('GET', url, undefined, as)).json()).data;
}

async function publicConfig() {
  const response = ok(await testApp.app.inject({ method: 'GET', url: '/v1/ads/config' }));
  return { response, config: dataOf(PublicAdsConfigSchema).parse(response.json()).data };
}

async function lastAudit(action: string) {
  return database.client.auditLog.findFirstOrThrow({
    where: { action },
    orderBy: { createdAt: 'desc' },
    select: { adminUserId: true, entityId: true, summary: true, details: true },
  });
}

async function adsTxtFor(content: string) {
  const current = await read('/v1/admin/ads/ads-txt', AdminAdsTxtSchema);
  return send('PUT', '/v1/admin/ads/ads-txt', { content, updatedAt: current.updatedAt });
}

async function switchAds(adsEnabled: boolean, reason = 'Testing the switch') {
  return send('PUT', '/v1/admin/ads/switch', { adsEnabled, reason });
}

describe('the ad settings', () => {
  it('reads and saves test mode, frequency limits and the break switches', async () => {
    const before = await read('/v1/admin/ads/settings', AdminAdsSettingsSchema);
    expect(before).toMatchObject({
      testMode: false,
      interstitialMinSeconds: 180,
      interstitialMaxPerSession: 6,
      preGameAdsEnabled: false,
      midGameAdsEnabled: true,
    });
    const saved = dataOf(AdminAdsSettingsSchema).parse(
      ok(
        await send('PUT', '/v1/admin/ads/settings', {
          testMode: false,
          interstitialMinSeconds: 300,
          interstitialMaxPerSession: 4,
          preGameAdsEnabled: true,
          midGameAdsEnabled: true,
          updatedAt: before.updatedAt,
        }),
      ).json(),
    ).data;
    expect(saved).toMatchObject({ interstitialMinSeconds: 300, interstitialMaxPerSession: 4 });
    expect(saved.updatedAt).not.toBe(before.updatedAt);

    // The generic settings route reads the same group, with the fields this route does not save kept.
    const group = await read('/v1/admin/settings/ads', SettingsGroupSchema);
    expect(group.values).toMatchObject({
      interstitialMinSeconds: 300,
      preGameAdsEnabled: true,
      adsEnabled: true,
    });

    const audit = await lastAudit('ads.settings_updated');
    expect(audit.adminUserId).toBe(admin.adminUserId);
    expect(audit.details).toMatchObject({
      changed: ['interstitialMinSeconds', 'interstitialMaxPerSession', 'preGameAdsEnabled'],
    });
    expect(testApp.cacheRefreshes).toEqual([['settings', 'ads']]);

    const { config } = await publicConfig();
    expect(config.inGame).toMatchObject({
      interstitialMinSeconds: 300,
      interstitialMaxPerSession: 4,
      preGameAdsEnabled: true,
    });
  });

  it('refuses a stale save, a gap below the minimum and an unknown field', async () => {
    const current = await read('/v1/admin/ads/settings', AdminAdsSettingsSchema);
    const body = {
      testMode: false,
      interstitialMinSeconds: 180,
      interstitialMaxPerSession: 6,
      preGameAdsEnabled: false,
      midGameAdsEnabled: true,
    };
    const stale = await send('PUT', '/v1/admin/ads/settings', {
      ...body,
      updatedAt: '2020-01-01T00:00:00.000Z',
    });
    expect(stale.statusCode).toBe(409);
    expect(errorOf(stale).code).toBe('STALE_UPDATE');
    const tooOften = await send('PUT', '/v1/admin/ads/settings', {
      ...body,
      interstitialMinSeconds: 30,
      updatedAt: current.updatedAt,
    });
    expect(tooOften.statusCode).toBe(400);
    const unknown = await send('PUT', '/v1/admin/ads/settings', {
      ...body,
      adsEnabled: false,
      updatedAt: current.updatedAt,
    });
    expect(unknown.statusCode).toBe(400);
    expect(testApp.cacheRefreshes).toEqual([]);
  });
});

describe('the emergency switch', () => {
  it('switches every ad off with a reason, and back on', async () => {
    const off = dataOf(AdsStatusSchema).parse(
      ok(await switchAds(false, 'A bad advertiser slipped through')).json(),
    ).data;
    expect(off).toEqual({
      adsEnabled: false,
      testMode: false,
      offReason: 'A bad advertiser slipped through',
    });
    const offAudit = await lastAudit('ads.switched_off');
    expect(offAudit.summary).toBe('Switched every ad off');
    expect(offAudit.details).toMatchObject({
      reason: 'A bad advertiser slipped through',
      changed: ['adsEnabled', 'offReason'],
    });
    expect(testApp.cacheRefreshes).toEqual([['settings', 'ads']]);

    // The public configuration is the switched-off answer at once, with the consent settings kept.
    const { config } = await publicConfig();
    expect({ ...config, consent: ADS_OFF_CONFIG.consent }).toEqual(ADS_OFF_CONFIG);
    const overview = await read('/v1/admin/ads/overview', AdsOverviewSchema);
    expect(overview.status.adsEnabled).toBe(false);

    const on = dataOf(AdsStatusSchema).parse(ok(await switchAds(true, 'Cleaned up')).json()).data;
    expect(on).toEqual({ adsEnabled: true, testMode: false, offReason: '' });
    expect((await lastAudit('ads.switched_on')).details).toMatchObject({ reason: 'Cleaned up' });
    expect((await publicConfig()).config.isEnabled).toBe(true);
  });

  it('always needs a reason', async () => {
    expect((await switchAds(false, '')).statusCode).toBe(400);
    expect((await send('PUT', '/v1/admin/ads/switch', { adsEnabled: false })).statusCode).toBe(400);
  });

  it('shows the status chips to every signed-in admin, whatever their permissions', async () => {
    const editor = await loginAsAdmin(database.client, { permissions: ['pages.manage'] });
    expect(await read('/v1/admin/ads/status', AdsStatusSchema, editor)).toEqual({
      adsEnabled: true,
      testMode: false,
      offReason: '',
    });
    const anonymous = await testApp.app.inject({ method: 'GET', url: '/v1/admin/ads/status' });
    expect(anonymous.statusCode).toBe(401);
  });
});

describe('the consent settings', () => {
  it('reads and saves them, refreshing the public configuration and the public settings', async () => {
    const before = await read('/v1/admin/ads/consent', AdminConsentSettingsSchema);
    expect(before).toMatchObject({
      requireConsent: true,
      tool: 'NONE',
      toolId: null,
      withoutConsent: 'NO_PROVIDER_ADS',
    });
    // Read once, so a stale cached copy would show.
    await testApp.app.inject({ method: 'GET', url: '/v1/settings' });
    ok(
      await send('PUT', '/v1/admin/ads/consent', {
        requireConsent: true,
        tool: 'STUB',
        toolId: 'zappyo-test',
        withoutConsent: 'NON_PERSONALISED',
        updatedAt: before.updatedAt,
      }),
    );
    expect(testApp.cacheRefreshes).toEqual([['settings', 'ads']]);
    expect((await lastAudit('ads.consent_updated')).details).toMatchObject({
      changed: ['tool', 'toolId', 'withoutConsent'],
    });
    expect((await publicConfig()).config.consent).toEqual({
      requireConsent: true,
      tool: 'STUB',
      toolId: 'zappyo-test',
      withoutConsent: 'NON_PERSONALISED',
    });
    const settings = dataOf(PublicSettingsSchema).parse(
      ok(await testApp.app.inject({ method: 'GET', url: '/v1/settings' })).json(),
    ).data;
    expect(settings.adSources.consentTool).toBe('STUB');

    const stale = await send('PUT', '/v1/admin/ads/consent', {
      requireConsent: false,
      tool: 'NONE',
      toolId: null,
      withoutConsent: 'NO_PROVIDER_ADS',
      updatedAt: before.updatedAt,
    });
    expect(stale.statusCode).toBe(409);
    const badId = await send('PUT', '/v1/admin/ads/consent', {
      requireConsent: true,
      tool: 'STUB',
      toolId: 'has spaces',
      withoutConsent: 'NON_PERSONALISED',
      updatedAt: null,
    });
    expect(badId.statusCode).toBe(400);
  });
});

describe('Cookiebot as the consent tool (P8-BE-18)', () => {
  const DOMAIN_GROUP_ID = '3f2a8c1e-5b7d-4e9f-a1c2-6d8e0b4f7a93';

  async function saveCookiebot(toolId: string | null) {
    const current = await read('/v1/admin/ads/consent', AdminConsentSettingsSchema);
    return send('PUT', '/v1/admin/ads/consent', {
      requireConsent: true,
      tool: 'COOKIEBOT',
      toolId,
      withoutConsent: 'NO_PROVIDER_ADS',
      updatedAt: current.updatedAt,
    });
  }

  it('needs its Domain Group ID, a UUID', async () => {
    for (const toolId of [null, 'zappyo-site', '3f2a8c1e5b7d4e9fa1c26d8e0b4f7a93']) {
      const refused = await saveCookiebot(toolId);
      expect(refused.statusCode, toolId ?? 'null').toBe(400);
      expect(errorOf(refused).code).toBe('VALIDATION_ERROR');
    }
    expect(testApp.cacheRefreshes).toEqual([]);
    expect((await read('/v1/admin/ads/consent', AdminConsentSettingsSchema)).tool).not.toBe(
      'COOKIEBOT',
    );
  });

  it('reaches the website with its id while every ad is switched off', async () => {
    const before = await read('/v1/admin/ads/consent', AdminConsentSettingsSchema);
    ok(await saveCookiebot(DOMAIN_GROUP_ID));
    expect(await read('/v1/admin/ads/consent', AdminConsentSettingsSchema)).toMatchObject({
      tool: 'COOKIEBOT',
      toolId: DOMAIN_GROUP_ID,
    });
    ok(await switchAds(false, 'Launching without ads'));

    const { config } = await publicConfig();
    expect(config.isEnabled).toBe(false);
    expect(config.placements).toEqual([]);
    expect(config.consent).toEqual({
      requireConsent: true,
      tool: 'COOKIEBOT',
      toolId: DOMAIN_GROUP_ID,
      withoutConsent: 'NO_PROVIDER_ADS',
    });
    const settings = dataOf(PublicSettingsSchema).parse(
      ok(await testApp.app.inject({ method: 'GET', url: '/v1/settings' })).json(),
    ).data;
    // The policy names the consent tool's hosts with ads off: no provider, but the tool.
    expect(settings.adSources).toEqual({ providers: [], consentTool: 'COOKIEBOT' });
    expect((await read('/v1/admin/ads/overview', AdsOverviewSchema)).consentTool).toBe('COOKIEBOT');

    // Put back what the other tests expect.
    ok(await switchAds(true, 'Back on for the other tests'));
    const saved = await read('/v1/admin/ads/consent', AdminConsentSettingsSchema);
    ok(await send('PUT', '/v1/admin/ads/consent', { ...before, updatedAt: saved.updatedAt }));
  });
});

describe('ads.txt', () => {
  it('answers 404 while none is saved', async () => {
    const response = await testApp.app.inject({ method: 'GET', url: '/v1/ads/ads-txt' });
    expect(response.statusCode).toBe(404);
  });

  it('saves checked lines and serves them exactly, as plain text', async () => {
    // The public read is cached: read once before the save so a stale copy would show.
    await testApp.app.inject({ method: 'GET', url: '/v1/ads/ads-txt' });
    const saved = dataOf(AdminAdsTxtSchema).parse(
      ok(await adsTxtFor(`# Zappyo\r\n${GOOGLE_LINE}   \r\n\r\n`)).json(),
    ).data;
    expect(saved.content).toBe(`# Zappyo\n${GOOGLE_LINE}\n`);
    expect(testApp.cacheRefreshes).toEqual([['settings', 'ads']]);
    expect(await lastAudit('ads.txt_updated')).toMatchObject({ summary: 'Saved ads.txt' });

    const response = ok(await testApp.app.inject({ method: 'GET', url: '/v1/ads/ads-txt' }));
    expect(response.headers['content-type']).toBe('text/plain; charset=utf-8');
    expect(response.body).toBe(`# Zappyo\n${GOOGLE_LINE}\n`);
  });

  it('refuses a broken line and says which', async () => {
    const response = await adsTxtFor(`${GOOGLE_LINE}\ngoogle.com, pub-1, PARTNER\n`);
    expect(response.statusCode).toBe(400);
    expect(response.body).toContain('Line 2: The third field must be DIRECT or RESELLER.');
  });

  it('suggests Google’s line for each Google provider with a publisher id', async () => {
    expect((await read('/v1/admin/ads/ads-txt', AdminAdsTxtSchema)).suggestedLines).toEqual([]);
    await database.client.adProvider.update({
      where: { key: 'h5_games_ads' },
      data: { publicConfig: { publisherId: PUBLISHER, adChannelId: null } },
    });
    await database.client.adProvider.update({
      where: { key: 'adsense_display' },
      data: { publicConfig: { publisherId: PUBLISHER } },
    });
    expect((await read('/v1/admin/ads/ads-txt', AdminAdsTxtSchema)).suggestedLines).toEqual([
      GOOGLE_LINE,
    ]);
  });
});

describe('the public ad configuration', () => {
  it('is cached in Redis and refreshed by an ad change', async () => {
    const { response, config } = await publicConfig();
    expect(response.headers['cache-control']).toBe('public, max-age=60');
    expect(config.testMode).toBe(false);
    // A change behind the API's back is not seen until the cache is cleared …
    const stored = await read('/v1/admin/settings/ads', SettingsGroupSchema);
    await database.client.siteSetting.update({
      where: { groupKey: 'ads' },
      data: { value: AdsSettingsSchema.parse({ ...stored.values, testMode: true }) },
    });
    expect((await publicConfig()).config.testMode).toBe(false);
    await forgetCachedReads(redis);
    expect((await publicConfig()).config.testMode).toBe(true);
    // … and a change through the API clears it.
    const current = await read('/v1/admin/ads/settings', AdminAdsSettingsSchema);
    ok(
      await send('PUT', '/v1/admin/ads/settings', {
        testMode: false,
        interstitialMinSeconds: 180,
        interstitialMaxPerSession: 6,
        preGameAdsEnabled: false,
        midGameAdsEnabled: true,
        updatedAt: current.updatedAt,
      }),
    );
    expect((await publicConfig()).config.testMode).toBe(false);
  });

  it('is closed in maintenance mode, as every visitor route', async () => {
    const maintenance = await read('/v1/admin/settings/maintenance', SettingsGroupSchema);
    ok(
      await send('PUT', '/v1/admin/settings/maintenance', {
        values: { ...maintenance.values, isEnabled: true },
        updatedAt: maintenance.updatedAt,
      }),
    );
    for (const url of ['/v1/ads/config', '/v1/ads/ads-txt']) {
      const closed = await testApp.app.inject({ method: 'GET', url });
      expect(closed.statusCode, url).toBe(503);
      expect(errorOf(closed).code).toBe('MAINTENANCE_MODE');
    }
    // The admin routes stay open.
    await read('/v1/admin/ads/status', AdsStatusSchema);
    const saved = await read('/v1/admin/settings/maintenance', SettingsGroupSchema);
    ok(
      await send('PUT', '/v1/admin/settings/maintenance', {
        values: { ...saved.values, isEnabled: false },
        updatedAt: saved.updatedAt,
      }),
    );
    ok(await testApp.app.inject({ method: 'GET', url: '/v1/ads/config' }));
  });
});

describe('the overview', () => {
  it('counts providers, placements and running campaigns', async () => {
    const overview = await read('/v1/admin/ads/overview', AdsOverviewSchema);
    // In the order of AD_PROVIDER_KEYS (the database enum's order).
    expect(overview.providers.map((provider) => provider.key)).toEqual([
      'internal_promo',
      'adsense_display',
      'h5_games_ads',
    ]);
    expect(overview.placements).toEqual({ total: 6, enabled: 0 });
    expect(overview.runningCampaigns).toBe(0);
    expect(overview.consentTool).toBe('STUB');
  });
});

describe('permissions', () => {
  const READS = [
    '/v1/admin/ads/overview',
    '/v1/admin/ads/settings',
    '/v1/admin/ads/consent',
    '/v1/admin/ads/ads-txt',
    '/v1/admin/ads/providers',
    '/v1/admin/ads/placements',
    '/v1/admin/ads/units',
    '/v1/admin/ads/campaigns',
    '/v1/admin/ads/reports?from=2026-12-01&to=2026-12-15',
  ];
  const ID = '0193e1c4-0000-7000-8000-000000000000';
  const WRITES: Array<[Method, string, object]> = [
    ['PUT', '/v1/admin/ads/switch', { adsEnabled: false, reason: 'Not allowed' }],
    [
      'PUT',
      '/v1/admin/ads/settings',
      {
        testMode: true,
        interstitialMinSeconds: 180,
        interstitialMaxPerSession: 6,
        preGameAdsEnabled: false,
        midGameAdsEnabled: true,
        updatedAt: null,
      },
    ],
    [
      'PUT',
      '/v1/admin/ads/consent',
      {
        requireConsent: true,
        tool: 'NONE',
        toolId: null,
        withoutConsent: 'NO_PROVIDER_ADS',
        updatedAt: null,
      },
    ],
    ['PUT', '/v1/admin/ads/ads-txt', { content: '', updatedAt: null }],
    ['PATCH', `/v1/admin/ads/providers/${ID}`, { isEnabled: true, updatedAt: SOME_DATE }],
    ['POST', `/v1/admin/ads/providers/${ID}/test-connection`, {}],
    ['POST', '/v1/admin/ads/placements', {}],
    ['PATCH', `/v1/admin/ads/placements/${ID}`, { updatedAt: SOME_DATE }],
    ['DELETE', `/v1/admin/ads/placements/${ID}`, {}],
    ['POST', '/v1/admin/ads/units', {}],
    ['PATCH', `/v1/admin/ads/units/${ID}`, { updatedAt: SOME_DATE }],
    ['DELETE', `/v1/admin/ads/units/${ID}`, {}],
    ['POST', '/v1/admin/ads/campaigns', {}],
    ['PUT', `/v1/admin/ads/campaigns/${ID}`, {}],
    ['DELETE', `/v1/admin/ads/campaigns/${ID}`, {}],
  ];

  it('lets an admin with ads.view read every ads screen and change nothing', async () => {
    const viewer = await loginAsAdmin(database.client, { roleKeys: ['analytics-viewer'] });
    for (const url of READS) {
      ok(await send('GET', url, undefined, viewer));
    }
    for (const [method, url, payload] of WRITES) {
      const response = await send(method, url, method === 'DELETE' ? undefined : payload, viewer);
      expect(response.statusCode, `${method} ${url}`).toBe(403);
    }
  });

  it('refuses every ads screen to an admin without ads.view', async () => {
    const editor = await loginAsAdmin(database.client, { roleKeys: ['content-manager'] });
    for (const url of READS) {
      expect((await send('GET', url, undefined, editor)).statusCode, url).toBe(403);
    }
  });

  it('lets an Advertising Manager change the ads, and nobody without a session', async () => {
    const manager = await loginAsAdmin(database.client, { roleKeys: ['advertising-manager'] });
    const current = await read('/v1/admin/ads/consent', AdminConsentSettingsSchema, manager);
    ok(
      await send(
        'PUT',
        '/v1/admin/ads/consent',
        {
          requireConsent: current.requireConsent,
          tool: current.tool,
          toolId: current.toolId,
          withoutConsent: current.withoutConsent,
          updatedAt: current.updatedAt,
        },
        manager,
      ),
    );
    const anonymous = await testApp.app.inject({ method: 'GET', url: '/v1/admin/ads/overview' });
    expect(anonymous.statusCode).toBe(401);
  });
});
