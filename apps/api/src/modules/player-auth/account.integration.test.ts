/**
 * P3-BE-14: the player's own account against a real database — changing the name and preferences (open
 * sessions see the change), and deleting the account: the password is needed, every row of the player goes,
 * the game counters come down, every session ends, and the email can register again (decision BE-0024).
 */
import {
  dataOf,
  ErrorBodySchema,
  PlayerCurrentSessionSchema,
  PlayerSchema,
} from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { BOT_CHECK_TEST_TOKEN } from '#src/common/bot-check/index.js';
import { DEFAULT_RATE_LIMITS } from '#src/common/rate-limit/buckets.js';
import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import {
  createAdminUser,
  createPlayerUser,
  createReadyGame,
  TEST_PLAYER_PASSWORD,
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

const PlayerBody = dataOf(PlayerSchema);
const SessionBody = dataOf(PlayerCurrentSessionSchema);
const ROOMY_LIMITS = {
  ...DEFAULT_RATE_LIMITS,
  'player-login': { limit: 10_000, windowSeconds: 600, failClosed: true },
  register: { limit: 10_000, windowSeconds: 3_600, failClosed: true },
  rating: { limit: 10_000, windowSeconds: 60, failClosed: false },
};

let testApp: TestApp;
let adminUserId: string;
let categoryId: string;

beforeAll(async () => {
  testApp = await buildTestApp({ database: database.client, redis, rateLimits: ROOMY_LIMITS });
  adminUserId = (await createAdminUser(database.client)).id;
  categoryId = (
    await database.client.category.create({
      data: { slug: 'account-games', name: 'Account games' },
    })
  ).id;
});

afterAll(async () => {
  await testApp.close();
});

async function publicGame(): Promise<{ id: string; slug: string }> {
  const game = await createReadyGame(database.client, { adminUserId, categoryId });
  await database.client.game.update({
    where: { id: game.id },
    data: { status: 'PUBLISHED', publishedAt: new Date('2026-12-01T00:00:00.000Z') },
  });
  await database.client.gameRuntimeConfig.upsert({
    where: { gameId: game.id },
    create: { gameId: game.id, sdkCapabilities: ['PROGRESS'] },
    update: { sdkCapabilities: ['PROGRESS'] },
  });
  return game;
}

async function login(email: string): Promise<string> {
  const response = await testApp.app.inject({
    method: 'POST',
    url: '/v1/auth/login',
    headers: WEB_ORIGIN_HEADER,
    payload: { email, password: TEST_PLAYER_PASSWORD },
  });
  expect(response.statusCode).toBe(200);
  return response.cookies.find((cookie) => cookie.name === PLAYER_COOKIE)?.value ?? '';
}

function send(
  method: 'PATCH' | 'DELETE' | 'PUT' | 'POST',
  url: string,
  token: string,
  payload?: Record<string, unknown>,
) {
  return testApp.app.inject({
    method,
    url,
    cookies: { [PLAYER_COOKIE]: token },
    headers: playerWriteHeaders(token),
    ...(payload === undefined ? {} : { payload }),
  });
}

async function sessionOf(token: string) {
  const response = await testApp.app.inject({
    url: '/v1/auth/session',
    cookies: { [PLAYER_COOKIE]: token },
  });
  return SessionBody.parse(response.json()).data;
}

async function counters(gameId: string) {
  const game = await database.client.game.findUniqueOrThrow({
    where: { id: gameId },
    select: { favoritesCount: true, likesCount: true, dislikesCount: true },
  });
  return {
    favorites: Number(game.favoritesCount),
    likes: Number(game.likesCount),
    dislikes: Number(game.dislikesCount),
  };
}

describe('PATCH /v1/auth/account', () => {
  it('changes the name and preferences, and every open session sees them', async () => {
    const player = await createPlayerUser(database.client, { displayName: 'Before' });
    const token = await login(player.email);
    const otherDevice = await login(player.email);
    expect((await sessionOf(token)).player?.preferences).toEqual({ theme: 'dark' });

    const renamed = await send('PATCH', '/v1/auth/account', token, { displayName: '  After  ' });
    expect(renamed.statusCode).toBe(200);
    expect(PlayerBody.parse(renamed.json()).data).toMatchObject({
      displayName: 'After',
      preferences: { theme: 'dark' },
    });

    const themed = await send('PATCH', '/v1/auth/account', token, {
      preferences: { theme: 'light' },
    });
    expect(PlayerBody.parse(themed.json()).data).toMatchObject({
      displayName: 'After',
      preferences: { theme: 'light' },
    });
    expect((await sessionOf(otherDevice)).player).toMatchObject({
      displayName: 'After',
      preferences: { theme: 'light' },
    });
  });

  it('refuses an empty change, unknown fields and a bad theme', async () => {
    const player = await createPlayerUser(database.client);
    const token = await login(player.email);
    for (const payload of [
      {},
      { displayName: '   ' },
      { preferences: { theme: 'pink' } },
      { preferences: { fontSize: 3 } },
      { email: 'new@example.com' },
    ]) {
      const response = await send('PATCH', '/v1/auth/account', token, payload);
      expect(response.statusCode).toBe(400);
      expect(ErrorBodySchema.parse(response.json()).error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('needs a session', async () => {
    const response = await testApp.app.inject({
      method: 'PATCH',
      url: '/v1/auth/account',
      headers: WEB_ORIGIN_HEADER,
      payload: { displayName: 'Nobody' },
    });
    expect(response.statusCode).toBe(401);
  });
});

describe('DELETE /v1/auth/account', () => {
  it('needs the password and changes nothing without it', async () => {
    const player = await createPlayerUser(database.client);
    const token = await login(player.email);

    const wrong = await send('DELETE', '/v1/auth/account', token, { password: 'not my password' });
    expect(wrong.statusCode).toBe(401);
    expect(ErrorBodySchema.parse(wrong.json()).error.code).toBe('INVALID_CREDENTIALS');
    expect((await send('DELETE', '/v1/auth/account', token, {})).statusCode).toBe(400);
    expect(await database.client.playerUser.count({ where: { id: player.id } })).toBe(1);
    expect((await sessionOf(token)).player?.id).toBe(player.id);
  });

  it('removes every row of the player, lowers the counters and ends every session', async () => {
    const [first, second] = [await publicGame(), await publicGame()];
    const player = await createPlayerUser(database.client);
    const stayer = await createPlayerUser(database.client);
    const token = await login(player.email);
    const otherDevice = await login(player.email);
    const stayerToken = await login(stayer.email);

    for (const game of [first, second]) {
      expect((await send('PUT', `/v1/me/favorites/${game.slug}`, token)).statusCode).toBe(204);
      expect((await send('PUT', `/v1/me/favorites/${game.slug}`, stayerToken)).statusCode).toBe(
        204,
      );
      expect(
        (await send('PUT', `/v1/me/progress/${game.slug}`, token, { data: { level: 1 } }))
          .statusCode,
      ).toBe(200);
    }
    await send('PUT', `/v1/games/${first.slug}/rating`, token, { value: 1 });
    await send('PUT', `/v1/games/${second.slug}/rating`, token, { value: -1 });
    await send('PUT', `/v1/games/${first.slug}/rating`, stayerToken, { value: 1 });
    await send('POST', '/v1/me/recently-played/sync', token, {
      plays: [{ slug: first.slug, playedAt: '2026-12-10T10:00:00.000Z' }],
    });
    expect(await counters(first.id)).toEqual({ favorites: 2, likes: 2, dislikes: 0 });
    expect(await counters(second.id)).toEqual({ favorites: 2, likes: 0, dislikes: 1 });

    const deleted = await send('DELETE', '/v1/auth/account', token, {
      password: TEST_PLAYER_PASSWORD,
    });
    expect(deleted.statusCode).toBe(204);
    const cleared = deleted.cookies.find((cookie) => cookie.name === PLAYER_COOKIE);
    expect(cleared?.value).toBe('');

    const id = player.id;
    expect(await database.client.playerUser.count({ where: { id } })).toBe(0);
    for (const count of [
      database.client.playerSession.count({ where: { playerUserId: id } }),
      database.client.playerAuthToken.count({ where: { playerUserId: id } }),
      database.client.gameFavorite.count({ where: { playerUserId: id } }),
      database.client.gamePlayHistory.count({ where: { playerUserId: id } }),
      database.client.gameRating.count({ where: { playerUserId: id } }),
      database.client.gameProgress.count({ where: { playerUserId: id } }),
    ]) {
      expect(await count).toBe(0);
    }
    expect(await counters(first.id)).toEqual({ favorites: 1, likes: 1, dislikes: 0 });
    expect(await counters(second.id)).toEqual({ favorites: 1, likes: 0, dislikes: 0 });

    // Both devices are logged out at once (the Redis copies went too); the other player is untouched.
    expect((await sessionOf(token)).player).toBeNull();
    expect((await sessionOf(otherDevice)).player).toBeNull();
    expect((await sessionOf(stayerToken)).player?.id).toBe(stayer.id);
  });

  it('lets the email register again', async () => {
    await database.client.siteSetting.upsert({
      where: { groupKey: 'registration' },
      create: { groupKey: 'registration', value: { isOpen: true } },
      update: { value: { isOpen: true } },
    });
    const player = await createPlayerUser(database.client);
    const token = await login(player.email);
    await send('DELETE', '/v1/auth/account', token, { password: TEST_PLAYER_PASSWORD });

    const registered = await testApp.app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      headers: WEB_ORIGIN_HEADER,
      payload: {
        email: player.email,
        password: TEST_PLAYER_PASSWORD,
        displayName: 'Again',
        botCheckToken: BOT_CHECK_TEST_TOKEN,
      },
    });
    expect(registered.statusCode).toBe(202);
    const again = await database.client.playerUser.findFirstOrThrow({
      where: { email: player.email },
    });
    expect(again.id).not.toBe(player.id);
    expect(again.displayName).toBe('Again');
  });
});
