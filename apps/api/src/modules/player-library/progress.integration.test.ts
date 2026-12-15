/**
 * P3-BE-13: saved progress against a real database — only games with the `PROGRESS` capability, one save
 * per player and game, the size limit from the settings, only the owner reads it, a confirmed email needed, and bad bodies refused
 * (decision BE-0023).
 */
import {
  dataOf,
  ErrorBodySchema,
  PROGRESS_MAX_BYTES,
  progressSizeOf,
  SavedProgressSchema,
} from '@zappyo/validation';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { forgetCachedReads } from '#test/helpers/cached-reads.js';
import {
  createAdminUser,
  createPlayerUser,
  createReadyGame,
} from '#test/helpers/factories/index.js';
import {
  PLAYER_COOKIE,
  playerWriteHeaders,
  WEB_ORIGIN_HEADER,
} from '#test/helpers/player-requests.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();

const ProgressBody = dataOf(SavedProgressSchema);

let testApp: TestApp;
let adminUserId: string;
let categoryId: string;

beforeAll(async () => {
  testApp = await buildTestApp({ database: database.client, redis });
  adminUserId = (await createAdminUser(database.client)).id;
  categoryId = (
    await database.client.category.create({ data: { slug: 'saving-games', name: 'Saving games' } })
  ).id;
});

afterAll(async () => {
  await testApp.close();
});

/** Every test starts with the SDK's limit, unless it sets its own. */
beforeEach(async () => {
  await setProgressLimit(PROGRESS_MAX_BYTES);
});

async function setProgressLimit(progressMaxBytes: number): Promise<void> {
  await database.client.siteSetting.upsert({
    where: { groupKey: 'player' },
    create: { groupKey: 'player', value: { progressMaxBytes } },
    update: { value: { progressMaxBytes } },
  });
  await forgetCachedReads(redis);
}

/** A published game; with `capabilities`, its runtime configuration lists them. */
async function publicGame(
  capabilities: string[] = ['PROGRESS'],
): Promise<{ id: string; slug: string }> {
  const game = await createReadyGame(database.client, { adminUserId, categoryId });
  await database.client.game.update({
    where: { id: game.id },
    data: { status: 'PUBLISHED', publishedAt: new Date('2026-12-01T00:00:00.000Z') },
  });
  await database.client.gameRuntimeConfig.upsert({
    where: { gameId: game.id },
    create: { gameId: game.id, sdkCapabilities: capabilities },
    update: { sdkCapabilities: capabilities },
  });
  return game;
}

/** A logged-in player's session token. */
async function signedIn(isEmailVerified = true): Promise<{ playerUserId: string; token: string }> {
  const player = await createPlayerUser(database.client, { isEmailVerified });
  const response = await testApp.app.inject({
    method: 'POST',
    url: '/v1/auth/login',
    headers: WEB_ORIGIN_HEADER,
    remoteAddress: `198.51.100.${String(Math.floor(Math.random() * 200) + 1)}`,
    payload: { email: player.email, password: player.password },
  });
  expect(response.statusCode).toBe(200);
  const token = response.cookies.find((cookie) => cookie.name === PLAYER_COOKIE)?.value ?? '';
  return { playerUserId: player.id, token };
}

function load(slug: string, token: string) {
  return testApp.app.inject({
    method: 'GET',
    url: `/v1/me/progress/${slug}`,
    cookies: { [PLAYER_COOKIE]: token },
  });
}

function save(slug: string, token: string, payload: Record<string, unknown>) {
  return testApp.app.inject({
    method: 'PUT',
    url: `/v1/me/progress/${slug}`,
    cookies: { [PLAYER_COOKIE]: token },
    headers: playerWriteHeaders(token),
    payload,
  });
}

describe('saved progress', () => {
  it('stores one save per player and game, the last save winning', async () => {
    const game = await publicGame();
    const { playerUserId, token } = await signedIn();

    const empty = await load(game.slug, token);
    expect(empty.statusCode).toBe(200);
    expect(ProgressBody.parse(empty.json()).data).toEqual({ data: null, savedAt: null });

    const first = await save(game.slug, token, { data: { level: 2, items: ['map', null] } });
    expect(first.statusCode).toBe(200);
    expect(ProgressBody.parse(first.json()).data.data).toEqual({ level: 2, items: ['map', null] });

    await save(game.slug, token, { data: { level: 3 } });
    const loaded = ProgressBody.parse((await load(game.slug, token)).json()).data;
    expect(loaded.data).toEqual({ level: 3 });
    expect(loaded.savedAt).not.toBeNull();

    const rows = await database.client.gameProgress.findMany({ where: { playerUserId } });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.sizeBytes).toBe(progressSizeOf({ level: 3 }));
  });

  it('clears the save when the game saves null', async () => {
    const game = await publicGame();
    const { playerUserId, token } = await signedIn();
    await save(game.slug, token, { data: { level: 1 } });

    const cleared = await save(game.slug, token, { data: null });
    expect(cleared.statusCode).toBe(200);
    expect(ProgressBody.parse(cleared.json()).data).toEqual({ data: null, savedAt: null });
    expect(await database.client.gameProgress.count({ where: { playerUserId } })).toBe(0);
  });

  it('refuses a game without the PROGRESS capability, and a game players cannot see', async () => {
    const plain = await publicGame(['LIFECYCLE']);
    const { token } = await signedIn();

    for (const response of [
      await load(plain.slug, token),
      await save(plain.slug, token, { data: 1 }),
    ]) {
      expect(response.statusCode).toBe(422);
      expect(ErrorBodySchema.parse(response.json()).error.code).toBe('PROGRESS_NOT_SUPPORTED');
    }

    const hidden = await createReadyGame(database.client, { adminUserId, categoryId });
    await database.client.gameRuntimeConfig.upsert({
      where: { gameId: hidden.id },
      create: { gameId: hidden.id, sdkCapabilities: ['PROGRESS'] },
      update: { sdkCapabilities: ['PROGRESS'] },
    });
    expect((await save(hidden.slug, token, { data: 1 })).statusCode).toBe(404);
    expect((await load('no-such-game', token)).statusCode).toBe(404);
  });

  it('refuses a save over the limit with 413 and keeps the last save', async () => {
    const game = await publicGame();
    const { token } = await signedIn();
    await save(game.slug, token, { data: 'kept' });

    // The JSON text of a string is its characters plus two quotes.
    const overSdkLimit = await save(game.slug, token, { data: 'x'.repeat(PROGRESS_MAX_BYTES - 1) });
    expect(overSdkLimit.statusCode).toBe(413);
    expect(ErrorBodySchema.parse(overSdkLimit.json()).error.code).toBe('PAYLOAD_TOO_LARGE');

    const atSdkLimit = await save(game.slug, token, { data: 'x'.repeat(PROGRESS_MAX_BYTES - 2) });
    expect(atSdkLimit.statusCode).toBe(200);

    await setProgressLimit(1024);
    expect((await save(game.slug, token, { data: 'y'.repeat(1023) })).statusCode).toBe(413);
    expect((await save(game.slug, token, { data: 'y'.repeat(1022) })).statusCode).toBe(200);
    const loaded = ProgressBody.parse((await load(game.slug, token)).json()).data;
    expect(loaded.data).toBe('y'.repeat(1022));
  });

  it('lets only the owner read a save, and needs a signed-in player', async () => {
    const game = await publicGame();
    const owner = await signedIn();
    const other = await signedIn();
    await save(game.slug, owner.token, { data: { secret: 'mine' } });

    const othersView = ProgressBody.parse((await load(game.slug, other.token)).json()).data;
    expect(othersView).toEqual({ data: null, savedAt: null });

    const visitor = await testApp.app.inject({
      method: 'GET',
      url: `/v1/me/progress/${game.slug}`,
    });
    expect(visitor.statusCode).toBe(401);
    const visitorSave = await testApp.app.inject({
      method: 'PUT',
      url: `/v1/me/progress/${game.slug}`,
      headers: WEB_ORIGIN_HEADER,
      payload: { data: 1 },
    });
    expect(visitorSave.statusCode).toBe(401);
  });

  it('needs a confirmed email', async () => {
    const game = await publicGame();
    const { token } = await signedIn(false);

    for (const response of [
      await load(game.slug, token),
      await save(game.slug, token, { data: 1 }),
    ]) {
      expect(response.statusCode).toBe(403);
      expect(ErrorBodySchema.parse(response.json()).error.code).toBe('EMAIL_NOT_VERIFIED');
    }
  });

  it('refuses a body that is not JSON, or has no value', async () => {
    const game = await publicGame();
    const { token } = await signedIn();

    const broken = await testApp.app.inject({
      method: 'PUT',
      url: `/v1/me/progress/${game.slug}`,
      cookies: { [PLAYER_COOKIE]: token },
      headers: { ...playerWriteHeaders(token), 'content-type': 'application/json' },
      payload: '{"data": {level: 3}',
    });
    expect(broken.statusCode).toBe(400);

    const missing = await save(game.slug, token, { level: 3 });
    expect(missing.statusCode).toBe(400);
    expect(ErrorBodySchema.parse(missing.json()).error.code).toBe('VALIDATION_ERROR');
  });
});
