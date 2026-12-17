/**
 * Phase 7 settings contracts (decision 0030 sections 4 and 7): the `analytics` and `features` groups, the
 * default player behaviour in `games`, and `analyticsCollecting`, `googleAnalyticsMeasurementId` and
 * `features` in the public settings.
 */
import { seedSettings } from '@zappyo/database/seed';
import {
  dataOf,
  ErrorBodySchema,
  PublicSettingsSchema,
  SETTINGS_DEFAULTS,
  SettingsGroupSchema,
  type PublicSettings,
} from '@zappyo/validation';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();

const GroupBody = dataOf(SettingsGroupSchema);
const PublicBody = dataOf(PublicSettingsSchema);

let testApp: TestApp;
let admin: SignedInAdmin;

beforeAll(async () => {
  testApp = await buildTestApp({ database: database.client, redis });
  admin = await loginAsAdmin(database.client, { permissions: ['settings.manage'] });
});

beforeEach(async () => {
  await database.client.siteSetting.deleteMany();
  await seedSettings(database.client);
  await redis.flush();
});

afterAll(async () => {
  await testApp.close();
});

function send(method: 'GET' | 'PUT', url: string, payload?: object) {
  return testApp.app.inject({
    method,
    url,
    cookies: admin.cookies,
    headers: method === 'GET' ? {} : admin.writeHeaders,
    ...(payload === undefined ? {} : { payload }),
  });
}

async function readGroup(group: string) {
  const response = await send('GET', `/v1/admin/settings/${group}`);
  expect(response.statusCode, response.body).toBe(200);
  return GroupBody.parse(response.json()).data;
}

async function saveGroup(group: string, values: Record<string, unknown>) {
  const { updatedAt } = await readGroup(group);
  return send('PUT', `/v1/admin/settings/${group}`, { values, updatedAt });
}

async function publicSettings(): Promise<PublicSettings> {
  const response = await testApp.app.inject({ url: '/v1/settings' });
  expect(response.statusCode).toBe(200);
  return PublicBody.parse(response.json()).data;
}

describe('the analytics and features groups', () => {
  it('are seeded with the defaults of decision 0030 and have no secret fields', async () => {
    const analytics = await readGroup('analytics');
    expect(analytics.values).toEqual(SETTINGS_DEFAULTS.analytics);
    expect(analytics.secrets).toEqual({});
    expect((await readGroup('features')).values).toEqual({
      ratings: true,
      favorites: true,
      gameReports: true,
    });
  });

  it('refuse values outside their bounds', async () => {
    const response = await saveGroup('analytics', {
      ...SETTINGS_DEFAULTS.analytics,
      rawEventRetentionDays: 1,
    });
    expect(response.statusCode).toBe(400);
    expect(ErrorBodySchema.parse(response.json()).error.code).toBe('VALIDATION_ERROR');
    expect((await saveGroup('features', { ratings: false })).statusCode).toBe(400);
  });
});

describe('the public settings', () => {
  it('say analytics is collecting, with no Google Analytics id and every feature on, by default', async () => {
    expect(await publicSettings()).toMatchObject({
      analyticsCollecting: true,
      googleAnalyticsMeasurementId: null,
      features: { ratings: true, favorites: true, gameReports: true },
    });
  });

  it('follow a saved analytics group and a switched-off feature at once', async () => {
    expect(await publicSettings()).toMatchObject({ analyticsCollecting: true });
    const analytics = await saveGroup('analytics', {
      ...SETTINGS_DEFAULTS.analytics,
      isCollecting: false,
      googleAnalyticsMeasurementId: 'g-ab12cd34ef',
    });
    expect(analytics.statusCode, analytics.body).toBe(200);
    const features = await saveGroup('features', {
      ...SETTINGS_DEFAULTS.features,
      ratings: false,
    });
    expect(features.statusCode, features.body).toBe(200);

    expect(await publicSettings()).toMatchObject({
      analyticsCollecting: false,
      googleAnalyticsMeasurementId: 'G-AB12CD34EF',
      features: { ratings: false, favorites: true, gameReports: true },
    });
  });
});

describe('the default player behaviour in the games group', () => {
  it('reads as the runtime configuration defaults and keeps a saved change', async () => {
    expect((await readGroup('games')).values).toEqual(SETTINGS_DEFAULTS.games);
    const playerDefaults = {
      ...SETTINGS_DEFAULTS.games.playerDefaults,
      loadingTimeoutSeconds: 90,
      isFullscreenAllowed: false,
    };
    const saved = await saveGroup('games', { ...SETTINGS_DEFAULTS.games, playerDefaults });
    expect(saved.statusCode, saved.body).toBe(200);
    expect((await readGroup('games')).values).toMatchObject({ playerDefaults });
  });

  it('saves the defaults when a screen built before Phase 7 sends the group without them', async () => {
    const { playerDefaults: _unknown, ...phase2Values } = SETTINGS_DEFAULTS.games;
    const saved = await saveGroup('games', { ...phase2Values, keptInactiveBuilds: 3 });
    expect(saved.statusCode, saved.body).toBe(200);
    expect((await readGroup('games')).values).toEqual({
      ...SETTINGS_DEFAULTS.games,
      keptInactiveBuilds: 3,
    });
  });
});
