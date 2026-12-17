/**
 * P3-BE-12: game ratings against a real database — one vote per voter per game, both counters right when a
 * vote changes or goes, requests at once, the summary below the minimum, the anonymous voter cookie, the
 * merge after login, and the rate limit (decision BE-0022).
 */
import { dataOf, ErrorBodySchema, GameRatingSchema, PublicGameSchema } from '@zappyo/validation';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { createVoterHasher } from '#src/common/crypto/index.js';
import { DEFAULT_RATE_LIMITS } from '#src/common/rate-limit/buckets.js';
import { buildTestApp, TEST_HASH_KEY, type TestApp } from '#test/helpers/build-test-app.js';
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

const VOTER_COOKIE = '__Host-zappyo_voter';
const RatingBody = dataOf(GameRatingSchema);
const ROOMY_LIMITS = {
  ...DEFAULT_RATE_LIMITS,
  rating: { limit: 10_000, windowSeconds: 60, failClosed: false },
  'global-public': { limit: 10_000, windowSeconds: 60, failClosed: false },
};

let testApp: TestApp;
let adminUserId: string;
let categoryId: string;

beforeAll(async () => {
  testApp = await buildTestApp({ database: database.client, redis, rateLimits: ROOMY_LIMITS });
  adminUserId = (await createAdminUser(database.client)).id;
  categoryId = (
    await database.client.category.create({ data: { slug: 'rated-games', name: 'Rated games' } })
  ).id;
});

afterAll(async () => {
  await testApp.close();
});

/** Every test starts with ratings shown from the first vote, unless it sets its own minimum. */
beforeEach(async () => {
  await setRatingMinimum(0);
});

async function setRatingMinimum(ratingMinimumVotes: number): Promise<void> {
  await database.client.siteSetting.upsert({
    where: { groupKey: 'player' },
    create: { groupKey: 'player', value: { ratingMinimumVotes } },
    update: { value: { ratingMinimumVotes } },
  });
  await forgetCachedReads(redis);
}

async function publicGame(): Promise<{ id: string; slug: string }> {
  const game = await createReadyGame(database.client, { adminUserId, categoryId });
  await database.client.game.update({
    where: { id: game.id },
    data: { status: 'PUBLISHED', publishedAt: new Date('2026-12-01T00:00:00.000Z') },
  });
  return game;
}

/** A logged-in player's session token. */
async function signedIn(): Promise<{ playerUserId: string; token: string }> {
  const player = await createPlayerUser(database.client);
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

interface Caller {
  /** A player's session token. */
  session?: string;
  /** An anonymous voter's cookie value. */
  voter?: string;
}

function rate(
  method: 'GET' | 'PUT' | 'DELETE',
  slug: string,
  caller: Caller,
  value?: 1 | -1,
  app: TestApp = testApp,
) {
  const cookies: Record<string, string> = {};
  if (caller.session !== undefined) {
    cookies[PLAYER_COOKIE] = caller.session;
  }
  if (caller.voter !== undefined) {
    cookies[VOTER_COOKIE] = caller.voter;
  }
  let headers: Record<string, string> = {};
  if (method !== 'GET') {
    headers = caller.session === undefined ? WEB_ORIGIN_HEADER : playerWriteHeaders(caller.session);
  }
  return app.app.inject({
    method,
    url: `/v1/games/${slug}/rating`,
    cookies,
    headers,
    ...(value === undefined ? {} : { payload: { value } }),
  });
}

async function counters(gameId: string): Promise<{ likes: number; dislikes: number }> {
  const game = await database.client.game.findUniqueOrThrow({
    where: { id: gameId },
    select: { likesCount: true, dislikesCount: true },
  });
  return { likes: Number(game.likesCount), dislikes: Number(game.dislikesCount) };
}

async function votesOn(gameId: string): Promise<number> {
  return database.client.gameRating.count({ where: { gameId } });
}

/** An anonymous visitor votes once and gets their voter cookie. */
async function anonymousVote(slug: string, value: 1 | -1): Promise<string> {
  const response = await rate('PUT', slug, {}, value);
  expect(response.statusCode).toBe(200);
  const cookie = response.cookies.find((candidate) => candidate.name === VOTER_COOKIE);
  expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax', path: '/' });
  expect(cookie?.domain).toBeUndefined();
  return cookie?.value ?? '';
}

describe('a player votes', () => {
  it('counts a vote once, moves both counters when it changes, and takes it back', async () => {
    const game = await publicGame();
    const { token } = await signedIn();
    const before = await database.client.game.findUniqueOrThrow({ where: { id: game.id } });

    const liked = await rate('PUT', game.slug, { session: token }, 1);
    expect(liked.statusCode).toBe(200);
    expect(RatingBody.parse(liked.json()).data).toEqual({
      myVote: 1,
      summary: { likes: 1, dislikes: 0, likePercent: 100 },
    });
    expect(liked.headers['cache-control']).toContain('no-store');
    // A player's vote sets no voter cookie.
    expect(liked.cookies.find((cookie) => cookie.name === VOTER_COOKIE)).toBeUndefined();

    expect((await rate('PUT', game.slug, { session: token }, 1)).statusCode).toBe(200);
    expect(await counters(game.id)).toEqual({ likes: 1, dislikes: 0 });

    const changed = await rate('PUT', game.slug, { session: token }, -1);
    expect(RatingBody.parse(changed.json()).data.myVote).toBe(-1);
    expect(await counters(game.id)).toEqual({ likes: 0, dislikes: 1 });
    expect(await votesOn(game.id)).toBe(1);

    const removed = await rate('DELETE', game.slug, { session: token });
    expect(RatingBody.parse(removed.json()).data).toEqual({ myVote: null, summary: null });
    expect(await counters(game.id)).toEqual({ likes: 0, dislikes: 0 });
    expect((await rate('DELETE', game.slug, { session: token })).statusCode).toBe(200);
    expect(await counters(game.id)).toEqual({ likes: 0, dislikes: 0 });

    // The counters do not move the game's version (the admin panel's stale check).
    const after = await database.client.game.findUniqueOrThrow({ where: { id: game.id } });
    expect(after.updatedAt).toEqual(before.updatedAt);
  });

  it('keeps both counters right when many votes arrive at once', async () => {
    const game = await publicGame();
    const players = await Promise.all(Array.from({ length: 6 }, () => signedIn()));
    // Each player sends a like and a dislike at the same time, twice over.
    await Promise.all(
      players.flatMap(({ token }) => [
        rate('PUT', game.slug, { session: token }, 1),
        rate('PUT', game.slug, { session: token }, -1),
        rate('PUT', game.slug, { session: token }, 1),
        rate('PUT', game.slug, { session: token }, -1),
      ]),
    );
    const votes = await database.client.gameRating.findMany({
      where: { gameId: game.id },
      select: { value: true },
    });
    expect(votes).toHaveLength(players.length);
    const { likes, dislikes } = await counters(game.id);
    expect(likes).toBe(votes.filter((vote) => vote.value === 1).length);
    expect(dislikes).toBe(votes.filter((vote) => vote.value === -1).length);

    // And when they all take it back at once, with a few repeats.
    await Promise.all(
      players.flatMap(({ token }) => [
        rate('DELETE', game.slug, { session: token }),
        rate('DELETE', game.slug, { session: token }),
      ]),
    );
    expect(await counters(game.id)).toEqual({ likes: 0, dislikes: 0 });
    expect(await votesOn(game.id)).toBe(0);
  });

  it('answers 404 for a game players cannot see, and refuses a vote that is not 1 or -1', async () => {
    const draft = await createReadyGame(database.client, { adminUserId, categoryId });
    const { token } = await signedIn();
    expect((await rate('GET', draft.slug, { session: token })).statusCode).toBe(404);
    const refused = await rate('PUT', draft.slug, {}, 1);
    expect(refused.statusCode).toBe(404);
    // No vote, so no voter cookie for a game that is not there.
    expect(refused.cookies.find((cookie) => cookie.name === VOTER_COOKIE)).toBeUndefined();

    const game = await publicGame();
    const odd = await testApp.app.inject({
      method: 'PUT',
      url: `/v1/games/${game.slug}/rating`,
      cookies: { [PLAYER_COOKIE]: token },
      headers: playerWriteHeaders(token),
      payload: { value: 2 },
    });
    expect(odd.statusCode).toBe(400);
    expect(await votesOn(game.id)).toBe(0);
  });
});

describe('the rating summary', () => {
  it('is null below the minimum number of votes, on the rating, the game page and the tiles', async () => {
    await setRatingMinimum(3);
    const game = await publicGame();
    const first = await signedIn();
    const second = await signedIn();
    await rate('PUT', game.slug, { session: first.token }, 1);
    const below = await rate('PUT', game.slug, { session: second.token }, -1);
    expect(RatingBody.parse(below.json()).data).toEqual({ myVote: -1, summary: null });
    const page = await testApp.app.inject({ method: 'GET', url: `/v1/games/${game.slug}` });
    expect(dataOf(PublicGameSchema).parse(page.json()).data.rating).toBeNull();

    await anonymousVote(game.slug, 1);
    const shown = await rate('GET', game.slug, {});
    expect(RatingBody.parse(shown.json()).data).toEqual({
      myVote: null,
      summary: { likes: 2, dislikes: 1, likePercent: 67 },
    });
    // The game page reads the same rule (straight from the database: the page is not cached in Redis).
    const pageAfter = await testApp.app.inject({ method: 'GET', url: `/v1/games/${game.slug}` });
    expect(dataOf(PublicGameSchema).parse(pageAfter.json()).data.rating).toEqual({
      likes: 2,
      dislikes: 1,
      likePercent: 67,
    });
  });
});

describe('an anonymous visitor votes', () => {
  it('gets a voter cookie with their first vote and keeps one vote with it', async () => {
    const game = await publicGame();
    // Reading sets no cookie.
    const read = await rate('GET', game.slug, {});
    expect(RatingBody.parse(read.json()).data.myVote).toBeNull();
    expect(read.cookies.find((cookie) => cookie.name === VOTER_COOKIE)).toBeUndefined();

    const voter = await anonymousVote(game.slug, 1);
    expect(voter).toMatch(/^[\w-]{43}$/);
    expect(RatingBody.parse((await rate('GET', game.slug, { voter })).json()).data.myVote).toBe(1);

    await rate('PUT', game.slug, { voter }, -1);
    expect(await counters(game.id)).toEqual({ likes: 0, dislikes: 1 });
    expect(await votesOn(game.id)).toBe(1);
    // Only a keyed hash of the cookie is stored, never the cookie itself.
    const row = await database.client.gameRating.findFirstOrThrow({ where: { gameId: game.id } });
    expect(row.visitorHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.visitorHash).not.toContain(voter);
    expect(row.visitorHash).toBe(createVoterHasher(TEST_HASH_KEY)(voter));

    // Another visitor is another voter.
    await anonymousVote(game.slug, -1);
    expect(await counters(game.id)).toEqual({ likes: 0, dislikes: 2 });

    await rate('DELETE', game.slug, { voter });
    expect(await counters(game.id)).toEqual({ likes: 0, dislikes: 1 });
  });

  it('joins the account after login, without counting anyone twice', async () => {
    const kept = await publicGame();
    const both = await publicGame();
    const voter = await anonymousVote(kept.slug, 1);
    await rate('PUT', both.slug, { voter }, 1);
    const { playerUserId, token } = await signedIn();
    // The player had already disliked the second game from another device.
    await rate('PUT', both.slug, { session: token }, -1);
    expect(await counters(both.id)).toEqual({ likes: 1, dislikes: 1 });

    // The next rating request carries both the session and the old voter cookie.
    const merged = await rate('GET', both.slug, { session: token, voter });
    expect(RatingBody.parse(merged.json()).data.myVote).toBe(-1);
    const cleared = merged.cookies.find((cookie) => cookie.name === VOTER_COOKIE);
    expect(cleared?.value).toBe('');

    // The player's own vote wins on the game they had voted on; the visitor's vote moved on the other.
    expect(await counters(both.id)).toEqual({ likes: 0, dislikes: 1 });
    expect(await counters(kept.id)).toEqual({ likes: 1, dislikes: 0 });
    expect(
      await database.client.gameRating.findMany({
        where: { gameId: { in: [kept.id, both.id] } },
        select: { gameId: true, playerUserId: true, visitorHash: true, value: true },
        orderBy: { value: 'asc' },
      }),
    ).toEqual([
      { gameId: both.id, playerUserId, visitorHash: null, value: -1 },
      { gameId: kept.id, playerUserId, visitorHash: null, value: 1 },
    ]);
    const myVote = await rate('GET', kept.slug, { session: token });
    expect(RatingBody.parse(myVote.json()).data.myVote).toBe(1);
  });
});

describe('the rating rate limit', () => {
  it('counts votes per address', async () => {
    const limited = await buildTestApp({
      database: database.client,
      redis,
      rateLimits: { ...ROOMY_LIMITS, rating: { limit: 2, windowSeconds: 60, failClosed: false } },
    });
    try {
      const game = await publicGame();
      const voteFrom = (remoteAddress: string, value: 1 | -1) =>
        limited.app.inject({
          method: 'PUT',
          url: `/v1/games/${game.slug}/rating`,
          headers: WEB_ORIGIN_HEADER,
          remoteAddress,
          payload: { value },
        });
      expect((await voteFrom('203.0.113.60', 1)).statusCode).toBe(200);
      expect((await voteFrom('203.0.113.60', -1)).statusCode).toBe(200);
      const third = await voteFrom('203.0.113.60', 1);
      expect(third.statusCode).toBe(429);
      expect(ErrorBodySchema.parse(third.json()).error.code).toBe('RATE_LIMITED');
      expect((await voteFrom('203.0.113.61', 1)).statusCode).toBe(200);
      // Reading the rating is not limited by this bucket.
      const read = await limited.app.inject({
        method: 'GET',
        url: `/v1/games/${game.slug}/rating`,
        remoteAddress: '203.0.113.60',
      });
      expect(read.statusCode).toBe(200);
    } finally {
      await limited.close();
    }
  });
});
