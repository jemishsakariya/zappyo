/**
 * P7-BE-10 and P7-BE-11 against a real database and Redis: every settings group reads, saves, refuses bad
 * values and writes an audit entry; saving `games` refreshes the game pages and a game without its own
 * runtime configuration plays with the saved player defaults; a switched-off feature answers
 * `403 FEATURE_DISABLED` on its routes and shows in the public settings at once (decision BE-0031).
 */
import { randomUUID } from 'node:crypto';

import { seedSettings } from '@zappyo/database/seed';
import {
  cacheTags,
  dataOf,
  ErrorBodySchema,
  GamePlaySchema,
  PublicSettingsSchema,
  RuntimeConfigSchema,
  SETTINGS_DEFAULTS,
  SETTINGS_GROUP_KEYS,
  SettingsGroupSchema,
  type FeaturesSettings,
} from '@zappyo/validation';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { BOT_CHECK_TEST_TOKEN } from '#src/common/bot-check/index.js';
import { DEFAULT_RATE_LIMITS } from '#src/common/rate-limit/buckets.js';
import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { createPlayerUser, createReadyGame } from '#test/helpers/factories/index.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import {
  PLAYER_COOKIE,
  playerWriteHeaders,
  WEB_ORIGIN_HEADER,
} from '#test/helpers/player-requests.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();

const GroupBody = dataOf(SettingsGroupSchema);
const PublicBody = dataOf(PublicSettingsSchema);
const PlayBody = dataOf(GamePlaySchema);
const RuntimeBody = dataOf(RuntimeConfigSchema);
const ROOMY_LIMITS = {
  ...DEFAULT_RATE_LIMITS,
  rating: { limit: 10_000, windowSeconds: 60, failClosed: false },
  'game-report': { limit: 10_000, windowSeconds: 60, failClosed: false },
  'global-public': { limit: 10_000, windowSeconds: 60, failClosed: false },
};

let testApp: TestApp;
let admin: SignedInAdmin;
let categoryId: string;

beforeAll(async () => {
  testApp = await buildTestApp({ database: database.client, redis, rateLimits: ROOMY_LIMITS });
  admin = await loginAsAdmin(database.client, {
    permissions: ['settings.manage', 'games.view', 'reports.manage'],
  });
  categoryId = (
    await database.client.category.create({
      data: { slug: `settings-${randomUUID().slice(0, 8)}`, name: 'Settings games' },
    })
  ).id;
});

beforeEach(async () => {
  await database.client.siteSetting.deleteMany();
  await seedSettings(database.client);
  await redis.flush();
});

afterAll(async () => {
  await testApp.close();
});

function asAdmin(method: 'GET' | 'PUT', url: string, payload?: object) {
  return testApp.app.inject({
    method,
    url,
    cookies: admin.cookies,
    headers: method === 'GET' ? {} : admin.writeHeaders,
    ...(payload === undefined ? {} : { payload }),
  });
}

async function readGroup(group: string) {
  const response = await asAdmin('GET', `/v1/admin/settings/${group}`);
  expect(response.statusCode, response.body).toBe(200);
  return GroupBody.parse(response.json()).data;
}

async function saveGroup(group: string, values: object) {
  const { updatedAt } = await readGroup(group);
  return asAdmin('PUT', `/v1/admin/settings/${group}`, { values, updatedAt });
}

async function saveFeatures(change: Partial<FeaturesSettings>): Promise<void> {
  const response = await saveGroup('features', { ...SETTINGS_DEFAULTS.features, ...change });
  expect(response.statusCode, response.body).toBe(200);
}

async function publishedGame(): Promise<{ id: string; slug: string }> {
  const game = await createReadyGame(database.client, {
    adminUserId: admin.adminUserId,
    categoryId,
  });
  await database.client.game.update({
    where: { id: game.id },
    data: { status: 'PUBLISHED', publishedAt: new Date('2026-12-01T00:00:00.000Z') },
  });
  return game;
}

async function playerToken(): Promise<string> {
  const player = await createPlayerUser(database.client);
  const response = await testApp.app.inject({
    method: 'POST',
    url: '/v1/auth/login',
    headers: WEB_ORIGIN_HEADER,
    remoteAddress: '198.51.100.70',
    payload: { email: player.email, password: player.password },
  });
  expect(response.statusCode, response.body).toBe(200);
  return response.cookies.find((cookie) => cookie.name === PLAYER_COOKIE)?.value ?? '';
}

function asPlayer(method: 'GET' | 'PUT' | 'DELETE' | 'POST', url: string, token: string) {
  return testApp.app.inject({
    method,
    url,
    cookies: { [PLAYER_COOKIE]: token },
    headers: method === 'GET' ? {} : playerWriteHeaders(token),
    ...(method === 'PUT' && url.endsWith('/rating') ? { payload: { value: 1 } } : {}),
    ...(method === 'POST' ? { payload: { slugs: [] } } : {}),
  });
}

function report(slug: string) {
  return testApp.app.inject({
    method: 'POST',
    url: `/v1/games/${slug}/reports`,
    headers: { ...WEB_ORIGIN_HEADER, 'idempotency-key': randomUUID() },
    payload: { botCheckToken: BOT_CHECK_TEST_TOKEN, reason: 'NOT_LOADING' },
  });
}

function errorCodeOf(response: { json: () => unknown }): string {
  return ErrorBodySchema.parse(response.json()).error.code;
}

async function publicFeatures(): Promise<FeaturesSettings> {
  const response = await testApp.app.inject({ url: '/v1/settings' });
  expect(response.statusCode).toBe(200);
  return PublicBody.parse(response.json()).data.features;
}

describe('every settings group (P7-BE-10)', () => {
  it.each([...SETTINGS_GROUP_KEYS])(
    '%s: reads, saves, refuses an unknown field and audit-logs the save',
    async (group) => {
      const before = await readGroup(group);
      expect(before.values).toEqual(SETTINGS_DEFAULTS[group]);

      const refused = await saveGroup(group, { ...SETTINGS_DEFAULTS[group], notAField: true });
      expect(refused.statusCode, refused.body).toBe(400);
      expect(errorCodeOf(refused)).toBe('VALIDATION_ERROR');

      const saved = await saveGroup(group, SETTINGS_DEFAULTS[group]);
      expect(saved.statusCode, saved.body).toBe(200);
      const after = await readGroup(group);
      expect(after.values).toEqual(SETTINGS_DEFAULTS[group]);
      expect(after.updatedAt).not.toBeNull();
      const entries = await database.client.auditLog.findMany({
        where: { action: 'settings.updated', entityId: group, adminUserId: admin.adminUserId },
      });
      expect(entries.length).toBeGreaterThanOrEqual(1);
    },
  );
});

describe('the player defaults in the games group (P7-BE-10)', () => {
  const playerDefaults = {
    aspectRatio: '4:3',
    orientation: 'LANDSCAPE',
    isFullscreenAllowed: false,
    loadingTimeoutSeconds: 90,
  } as const;

  it('refreshes the game pages and the settings when saved', async () => {
    const before = testApp.cacheRefreshes.length;
    const saved = await saveGroup('games', { ...SETTINGS_DEFAULTS.games, playerDefaults });
    expect(saved.statusCode, saved.body).toBe(200);
    const tags = testApp.cacheRefreshes.slice(before).flat();
    expect(tags).toEqual(expect.arrayContaining([cacheTags.settings(), cacheTags.games()]));
  });

  it('are how a game without its own runtime configuration plays, read again after a save', async () => {
    const game = await publishedGame();
    await database.client.gameRuntimeConfig.deleteMany({ where: { gameId: game.id } });
    const first = await testApp.app.inject({ url: `/v1/games/${game.slug}/play` });
    expect(PlayBody.parse(first.json()).data).toMatchObject({
      aspectRatio: '16:9',
      loadingTimeoutSeconds: SETTINGS_DEFAULTS.games.playerDefaults.loadingTimeoutSeconds,
    });

    const saved = await saveGroup('games', { ...SETTINGS_DEFAULTS.games, playerDefaults });
    expect(saved.statusCode, saved.body).toBe(200);

    const play = await testApp.app.inject({ url: `/v1/games/${game.slug}/play` });
    expect(play.statusCode, play.body).toBe(200);
    expect(PlayBody.parse(play.json()).data).toMatchObject({
      aspectRatio: '4:3',
      orientation: 'LANDSCAPE',
      isFullscreenAllowed: false,
      loadingTimeoutSeconds: 90,
    });
    const runtime = await asAdmin('GET', `/v1/admin/games/${game.id}/runtime-config`);
    expect(runtime.statusCode, runtime.body).toBe(200);
    expect(RuntimeBody.parse(runtime.json()).data).toMatchObject({
      ...playerDefaults,
      updatedAt: null,
    });
  });
});

describe('feature flags (P7-BE-11)', () => {
  it('are on by default, so the routes they guard work', async () => {
    const game = await publishedGame();
    const token = await playerToken();
    expect(await publicFeatures()).toEqual({ ratings: true, favorites: true, gameReports: true });
    expect((await asPlayer('PUT', `/v1/games/${game.slug}/rating`, token)).statusCode).toBe(200);
    expect((await asPlayer('PUT', `/v1/me/favorites/${game.slug}`, token)).statusCode).toBe(204);
    expect((await report(game.slug)).statusCode).toBe(201);
  });

  it('ratings off: the rating routes answer 403 FEATURE_DISABLED, the game page still works', async () => {
    const game = await publishedGame();
    const token = await playerToken();
    await saveFeatures({ ratings: false });

    expect(await publicFeatures()).toEqual({ ratings: false, favorites: true, gameReports: true });
    for (const method of ['GET', 'PUT', 'DELETE'] as const) {
      const response = await asPlayer(method, `/v1/games/${game.slug}/rating`, token);
      expect(response.statusCode, `${method} ${response.body}`).toBe(403);
      expect(errorCodeOf(response)).toBe('FEATURE_DISABLED');
    }
    expect((await testApp.app.inject({ url: `/v1/games/${game.slug}` })).statusCode).toBe(200);

    await saveFeatures({ ratings: true });
    expect((await asPlayer('PUT', `/v1/games/${game.slug}/rating`, token)).statusCode).toBe(200);
  });

  it('favorites off: adding, removing and syncing answer 403, the saved list still reads', async () => {
    const game = await publishedGame();
    const token = await playerToken();
    await saveFeatures({ favorites: false });

    for (const [method, url] of [
      ['PUT', `/v1/me/favorites/${game.slug}`],
      ['DELETE', `/v1/me/favorites/${game.slug}`],
      ['POST', '/v1/me/favorites/sync'],
    ] as const) {
      const response = await asPlayer(method, url, token);
      expect(response.statusCode, `${method} ${url} ${response.body}`).toBe(403);
      expect(errorCodeOf(response)).toBe('FEATURE_DISABLED');
    }
    expect((await asPlayer('GET', '/v1/me/favorites', token)).statusCode).toBe(200);
  });

  it('game reports off: a visitor cannot report, staff still read the reports', async () => {
    const game = await publishedGame();
    await saveFeatures({ gameReports: false });

    const response = await report(game.slug);
    expect(response.statusCode, response.body).toBe(403);
    expect(errorCodeOf(response)).toBe('FEATURE_DISABLED');
    expect((await asAdmin('GET', '/v1/admin/game-reports')).statusCode).toBe(200);
  });
});
