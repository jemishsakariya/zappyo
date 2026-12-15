/**
 * P3-BE-10 and P3-BE-11: favorites and recently played against a real database — only public games, one row
 * per game, the counter under requests at once, syncs, the cap and the order, and that a player only ever
 * sees their own lists.
 */
import {
  dataOf,
  ErrorBodySchema,
  FAVORITES_MAX,
  FavoriteSlugsSchema,
  listOf,
  PublicGameSummarySchema,
  RECENTLY_PLAYED_LIMIT,
  RecentlyPlayedEntrySchema,
} from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { createManualClock } from '#src/common/time/clock.js';
import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import {
  createAdminUser,
  createPlayerUser,
  createReadyGame,
  type CreatedPlayerUser,
} from '#test/helpers/factories/index.js';
import { PLAYER_COOKIE, playerWriteHeaders } from '#test/helpers/player-requests.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();

const FavoritesPage = listOf(PublicGameSummarySchema);
const SlugsBody = dataOf(FavoriteSlugsSchema);
const RecentBody = dataOf(z.array(RecentlyPlayedEntrySchema));

const clock = createManualClock(new Date('2026-12-15T12:00:00.000Z'));
let testApp: TestApp;
let adminUserId: string;
let categoryId: string;

beforeAll(async () => {
  testApp = await buildTestApp({ database: database.client, redis, clock });
  adminUserId = (await createAdminUser(database.client)).id;
  categoryId = (
    await database.client.category.create({
      data: { slug: 'library-games', name: 'Library games' },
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
  return game;
}

async function draftGame(): Promise<{ id: string; slug: string }> {
  return createReadyGame(database.client, { adminUserId, categoryId });
}

/** A logged-in player and their session token. */
async function signedIn(options: { isEmailVerified?: boolean } = {}) {
  const player = await createPlayerUser(database.client, options);
  const response = await testApp.app.inject({
    method: 'POST',
    url: '/v1/auth/login',
    headers: { origin: 'https://zappyo.test' },
    remoteAddress: `198.51.100.${String(Math.floor(Math.random() * 200) + 1)}`,
    payload: { email: player.email, password: player.password },
  });
  expect(response.statusCode).toBe(200);
  const token = response.cookies.find((cookie) => cookie.name === PLAYER_COOKIE)?.value ?? '';
  return { player, token };
}

function call(
  method: 'GET' | 'PUT' | 'DELETE' | 'POST',
  url: string,
  token: string,
  payload?: object,
) {
  return testApp.app.inject({
    method,
    url,
    cookies: { [PLAYER_COOKIE]: token },
    ...(method === 'GET' ? {} : { headers: playerWriteHeaders(token) }),
    ...(payload === undefined ? {} : { payload }),
  });
}

async function favoritesCount(gameId: string): Promise<number> {
  const game = await database.client.game.findUniqueOrThrow({
    where: { id: gameId },
    select: { favoritesCount: true },
  });
  return Number(game.favoritesCount);
}

async function favoriteSlugs(token: string): Promise<string[]> {
  const response = await call('GET', '/v1/me/favorites?pageSize=100', token);
  expect(response.statusCode).toBe(200);
  return FavoritesPage.parse(response.json()).data.map((game) => game.slug);
}

describe('favorites', () => {
  it('adds a public game once, however often it is added, and counts it once', async () => {
    const game = await publicGame();
    const { token } = await signedIn();
    const before = await database.client.game.findUniqueOrThrow({ where: { id: game.id } });

    expect((await call('PUT', `/v1/me/favorites/${game.slug}`, token)).statusCode).toBe(204);
    expect((await call('PUT', `/v1/me/favorites/${game.slug}`, token)).statusCode).toBe(204);

    expect(await favoriteSlugs(token)).toEqual([game.slug]);
    expect(await favoritesCount(game.id)).toBe(1);
    // The counter does not move the game's version (the admin panel's stale check).
    const after = await database.client.game.findUniqueOrThrow({ where: { id: game.id } });
    expect(after.updatedAt).toEqual(before.updatedAt);

    expect((await call('DELETE', `/v1/me/favorites/${game.slug}`, token)).statusCode).toBe(204);
    expect((await call('DELETE', `/v1/me/favorites/${game.slug}`, token)).statusCode).toBe(204);
    expect(await favoriteSlugs(token)).toEqual([]);
    expect(await favoritesCount(game.id)).toBe(0);
  });

  it('keeps the counter right when many players add and remove at once', async () => {
    const game = await publicGame();
    const players = await Promise.all(Array.from({ length: 8 }, () => signedIn()));
    await Promise.all(
      players.flatMap(({ token }) => [
        call('PUT', `/v1/me/favorites/${game.slug}`, token),
        call('PUT', `/v1/me/favorites/${game.slug}`, token),
      ]),
    );
    expect(await favoritesCount(game.id)).toBe(8);
    await Promise.all(
      players
        .slice(0, 3)
        .flatMap(({ token }) => [
          call('DELETE', `/v1/me/favorites/${game.slug}`, token),
          call('DELETE', `/v1/me/favorites/${game.slug}`, token),
        ]),
    );
    expect(await favoritesCount(game.id)).toBe(5);
    expect(await database.client.gameFavorite.count({ where: { gameId: game.id } })).toBe(5);
  });

  it('refuses a game players cannot see, and hides a favorite whose game is hidden', async () => {
    const draft = await draftGame();
    const game = await publicGame();
    const { token } = await signedIn();

    const refused = await call('PUT', `/v1/me/favorites/${draft.slug}`, token);
    expect(refused.statusCode).toBe(404);
    expect((await call('PUT', '/v1/me/favorites/no-such-game', token)).statusCode).toBe(404);

    await call('PUT', `/v1/me/favorites/${game.slug}`, token);
    await database.client.game.update({ where: { id: game.id }, data: { status: 'HIDDEN' } });
    expect(await favoriteSlugs(token)).toEqual([]);
    const hiddenPage = FavoritesPage.parse((await call('GET', '/v1/me/favorites', token)).json());
    expect(hiddenPage.meta.total).toBe(0);
    await database.client.game.update({ where: { id: game.id }, data: { status: 'PUBLISHED' } });
    expect(await favoriteSlugs(token)).toEqual([game.slug]);
  });

  it('lists newest first, a page at a time', async () => {
    const games = [await publicGame(), await publicGame(), await publicGame()];
    const { token } = await signedIn();
    for (const game of games) {
      clock.advance(1_000);
      await call('PUT', `/v1/me/favorites/${game.slug}`, token);
    }
    const page = FavoritesPage.parse(
      (await call('GET', '/v1/me/favorites?page=2&pageSize=2', token)).json(),
    );
    expect(page.meta).toEqual({ page: 2, pageSize: 2, total: 3, totalPages: 2 });
    expect(page.data.map((game) => game.slug)).toEqual([games[0]?.slug]);
    expect(await favoriteSlugs(token)).toEqual(games.map((game) => game.slug).toReversed());
  });

  it("syncs the browser's list once: no duplicates, unknown and hidden games ignored", async () => {
    const kept = await publicGame();
    const fromBrowser = await publicGame();
    const draft = await draftGame();
    const { token } = await signedIn();
    await call('PUT', `/v1/me/favorites/${kept.slug}`, token);

    const response = await call('POST', '/v1/me/favorites/sync', token, {
      slugs: [fromBrowser.slug, kept.slug, draft.slug, 'no-such-game', fromBrowser.slug],
    });
    expect(response.statusCode).toBe(200);
    expect(new Set(SlugsBody.parse(response.json()).data.slugs)).toEqual(
      new Set([kept.slug, fromBrowser.slug]),
    );
    expect(await favoritesCount(kept.id)).toBe(1);
    expect(await favoritesCount(fromBrowser.id)).toBe(1);

    // Again: nothing changes.
    await call('POST', '/v1/me/favorites/sync', token, { slugs: [fromBrowser.slug] });
    expect(await favoritesCount(fromBrowser.id)).toBe(1);
  });

  it('stops at the limit', async () => {
    const game = await publicGame();
    const other = await publicGame();
    const { player, token } = await signedIn();
    await fillFavorites(player, FAVORITES_MAX);

    const refused = await call('PUT', `/v1/me/favorites/${game.slug}`, token);
    expect(refused.statusCode).toBe(422);
    expect(ErrorBodySchema.parse(refused.json()).error.code).toBe('FAVORITES_LIMIT');
    const synced = await call('POST', '/v1/me/favorites/sync', token, { slugs: [other.slug] });
    expect(synced.statusCode).toBe(200);
    expect(await favoritesCount(other.id)).toBe(0);
  });

  it('needs a confirmed email and a session, and shows each player only their own', async () => {
    const game = await publicGame();
    const unconfirmed = await signedIn({ isEmailVerified: false });
    const refused = await call('PUT', `/v1/me/favorites/${game.slug}`, unconfirmed.token);
    expect(refused.statusCode).toBe(403);
    expect(ErrorBodySchema.parse(refused.json()).error.code).toBe('EMAIL_NOT_VERIFIED');
    expect((await call('GET', '/v1/me/favorites', unconfirmed.token)).statusCode).toBe(403);

    const visitor = await testApp.app.inject({ url: '/v1/me/favorites' });
    expect(visitor.statusCode).toBe(401);

    const owner = await signedIn();
    const someoneElse = await signedIn();
    await call('PUT', `/v1/me/favorites/${game.slug}`, owner.token);
    expect(await favoriteSlugs(someoneElse.token)).toEqual([]);
    // Removing it as someone else changes nothing for the owner.
    await call('DELETE', `/v1/me/favorites/${game.slug}`, someoneElse.token);
    expect(await favoriteSlugs(owner.token)).toEqual([game.slug]);
  });
});

/** Give a player `count` favorite rows of new (draft) games, straight in the database. */
async function fillFavorites(player: CreatedPlayerUser, count: number): Promise<void> {
  const category = categoryId;
  const ids: string[] = [];
  for (let index = 0; index < count; index += 1) {
    ids.push(
      (
        await database.client.game.create({
          data: {
            gameKey: `fill${String(index)}${Math.random().toString(36).slice(2, 8)}`,
            slug: `fill-${String(index)}-${Math.random().toString(36).slice(2, 8)}`,
            title: 'Filler',
            integrationMethod: 'ZIP_UPLOAD',
            primaryCategoryId: category,
          },
          select: { id: true },
        })
      ).id,
    );
  }
  await database.client.gameFavorite.createMany({
    data: ids.map((gameId) => ({ playerUserId: player.id, gameId })),
  });
}

describe('recently played', () => {
  it('records plays, newest first, keeping the latest time of each game', async () => {
    const first = await publicGame();
    const second = await publicGame();
    const { token } = await signedIn();

    const response = await call('POST', '/v1/me/recently-played/sync', token, {
      plays: [
        { slug: first.slug, playedAt: '2026-12-15T10:00:00.000Z' },
        { slug: second.slug, playedAt: '2026-12-15T11:00:00.000Z' },
        { slug: first.slug, playedAt: '2026-12-15T09:00:00.000Z' },
      ],
    });
    expect(response.statusCode).toBe(200);
    expect(
      RecentBody.parse(response.json()).data.map((entry) => [entry.game.slug, entry.playedAt]),
    ).toEqual([
      [second.slug, '2026-12-15T11:00:00.000Z'],
      [first.slug, '2026-12-15T10:00:00.000Z'],
    ]);

    // An older time never moves a game back; a newer one moves it to the top.
    await call('POST', '/v1/me/recently-played/sync', token, {
      plays: [
        { slug: second.slug, playedAt: '2026-12-14T00:00:00.000Z' },
        { slug: first.slug, playedAt: '2026-12-15T11:30:00.000Z' },
      ],
    });
    const list = RecentBody.parse((await call('GET', '/v1/me/recently-played', token)).json()).data;
    expect(list.map((entry) => [entry.game.slug, entry.playedAt])).toEqual([
      [first.slug, '2026-12-15T11:30:00.000Z'],
      [second.slug, '2026-12-15T11:00:00.000Z'],
    ]);
  });

  it('counts a time in the future as now, and ignores unknown and hidden games', async () => {
    const game = await publicGame();
    const draft = await draftGame();
    const { token } = await signedIn();
    const response = await call('POST', '/v1/me/recently-played/sync', token, {
      plays: [
        { slug: game.slug, playedAt: '2030-01-01T00:00:00.000Z' },
        { slug: draft.slug, playedAt: '2026-12-15T10:00:00.000Z' },
        { slug: 'no-such-game', playedAt: '2026-12-15T10:00:00.000Z' },
      ],
    });
    expect(RecentBody.parse(response.json()).data).toEqual([
      expect.objectContaining({ playedAt: clock.now().toISOString() }),
    ]);
  });

  it(`keeps only the newest ${String(RECENTLY_PLAYED_LIMIT)} games`, async () => {
    const games = await Promise.all(
      Array.from({ length: RECENTLY_PLAYED_LIMIT + 3 }, () => publicGame()),
    );
    const { player, token } = await signedIn();
    const base = Date.parse('2026-12-01T00:00:00.000Z');
    await call('POST', '/v1/me/recently-played/sync', token, {
      plays: games.slice(0, RECENTLY_PLAYED_LIMIT).map((game, index) => ({
        slug: game.slug,
        playedAt: new Date(base + index * 60_000).toISOString(),
      })),
    });
    await call('POST', '/v1/me/recently-played/sync', token, {
      plays: games.slice(RECENTLY_PLAYED_LIMIT).map((game, index) => ({
        slug: game.slug,
        playedAt: new Date(base + (RECENTLY_PLAYED_LIMIT + index) * 60_000).toISOString(),
      })),
    });
    expect(
      await database.client.gamePlayHistory.count({ where: { playerUserId: player.id } }),
    ).toBe(RECENTLY_PLAYED_LIMIT);
    const list = RecentBody.parse((await call('GET', '/v1/me/recently-played', token)).json()).data;
    expect(list).toHaveLength(RECENTLY_PLAYED_LIMIT);
    expect(list[0]?.game.slug).toBe(games.at(-1)?.slug);
    // The three oldest plays were dropped.
    const kept = new Set(list.map((entry) => entry.game.slug));
    expect(games.slice(0, 3).some((game) => kept.has(game.slug))).toBe(false);
  });

  it('works for an unconfirmed player, needs a session, and shows each player only their own', async () => {
    const game = await publicGame();
    const unconfirmed = await signedIn({ isEmailVerified: false });
    const response = await call('POST', '/v1/me/recently-played/sync', unconfirmed.token, {
      plays: [{ slug: game.slug, playedAt: '2026-12-15T10:00:00.000Z' }],
    });
    expect(response.statusCode).toBe(200);
    const someoneElse = await signedIn();
    const theirs = await call('GET', '/v1/me/recently-played', someoneElse.token);
    expect(RecentBody.parse(theirs.json()).data).toEqual([]);
    expect((await testApp.app.inject({ url: '/v1/me/recently-played' })).statusCode).toBe(401);
  });
});
