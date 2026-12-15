/**
 * P3-BE-04: search and suggestions against a real database — ranking (title above description, then
 * popularity), tag and category words, typo-tolerant suggestions, only public games, blank, too long and odd
 * queries, and the `search` rate-limit bucket.
 *
 * Each test searches for its own made-up words, so games made by other tests in this file never match.
 */
import { randomInt } from 'node:crypto';

import {
  ErrorBodySchema,
  listOf,
  PublicGameSummarySchema,
  SEARCH_QUERY_MAX_LENGTH,
  SEARCH_SUGGESTIONS_MAX,
  SearchSuggestionsSchema,
  SUPER_ADMIN_ROLE_KEY,
} from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { DEFAULT_RATE_LIMITS } from '#src/common/rate-limit/buckets.js';
import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { createReadyGame, type CreateReadyGameOptions } from '#test/helpers/factories/index.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');
const SearchBody = listOf(PublicGameSummarySchema);
/** Many searches from one test address: the bucket itself is tested at the end. */
const ROOMY_LIMITS = {
  ...DEFAULT_RATE_LIMITS,
  search: { limit: 10_000, windowSeconds: 60, failClosed: false },
};

let testApp: TestApp;
let admin: SignedInAdmin;
let categoryId: string;

beforeAll(async () => {
  testApp = await buildTestApp({
    database: database.client,
    redis,
    environment: STORAGE_ENV,
    rateLimits: ROOMY_LIMITS,
  });
  admin = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
  categoryId = (
    await database.client.category.create({ data: { slug: 'search-games', name: 'Search games' } })
  ).id;
});

afterAll(async () => {
  await testApp.close();
});

/** A made-up word of letters only, so the text search and trigrams treat it as one plain word. */
function word(length = 9): string {
  return Array.from({ length }, () => String.fromCharCode(97 + randomInt(26))).join('');
}

function get(url: string, remoteAddress?: string, app: TestApp = testApp) {
  return app.app.inject({
    method: 'GET',
    url,
    ...(remoteAddress === undefined ? {} : { remoteAddress }),
  });
}

async function adminPost(url: string, payload?: object) {
  const response = await testApp.app.inject({
    method: 'POST',
    url,
    cookies: admin.cookies,
    headers: admin.writeHeaders,
    ...(payload === undefined ? {} : { payload }),
  });
  expect(response.statusCode, `${url}: ${response.body}`).toBeLessThan(300);
}

type GameText = Partial<Omit<CreateReadyGameOptions, 'adminUserId' | 'categoryId'>> & {
  categoryId?: string;
};

/** A ready game, published through the admin route unless `publish` is false. */
async function makeGame(text: GameText, { publish = true } = {}) {
  const game = await createReadyGame(database.client, {
    adminUserId: admin.adminUserId,
    categoryId,
    ...text,
  });
  if (publish) {
    await adminPost(`/v1/admin/games/${game.id}/publish`);
  }
  return game;
}

async function search(query: string) {
  const response = await get(`/v1/search?${new URLSearchParams({ q: query }).toString()}`);
  expect(response.statusCode, response.body).toBe(200);
  return SearchBody.parse(response.json());
}

async function searchSlugs(query: string): Promise<string[]> {
  return (await search(query)).data.map((game) => game.slug);
}

async function suggestionSlugs(query: string): Promise<string[]> {
  const response = await get(
    `/v1/search/suggestions?${new URLSearchParams({ q: query }).toString()}`,
  );
  expect(response.statusCode, response.body).toBe(200);
  return SearchSuggestionsSchema.parse(response.json()).data.map((game) => game.slug);
}

describe('GET /v1/search', () => {
  it('ranks a title match above a description match, even a newer one', async () => {
    const term = word();
    const inTitle = await makeGame({ title: `Space ${term}` });
    const inLongText = await makeGame({ longDescriptionHtml: `<p>Meet the <b>${term}</b>.</p>` });
    const inShortText = await makeGame({ shortDescription: `A ${term} adventure.` });

    const response = await get(`/v1/search?q=${term}`);
    expect(response.headers['cache-control']).toBe('public, max-age=60');
    const page = SearchBody.parse(response.json());

    expect(page.data.map((game) => game.slug)).toEqual([
      inTitle.slug,
      inShortText.slug,
      inLongText.slug,
    ]);
    expect(page.meta).toEqual({ page: 1, pageSize: 24, total: 3, totalPages: 1 });
    expect(page.data[0]).toMatchObject({
      title: `Space ${term}`,
      primaryCategory: { slug: 'search-games' },
    });
  });

  it('finds a game by the name of its tag or of any of its categories', async () => {
    const tagWord = word();
    const categoryWord = word();
    const tag = await database.client.tag.create({ data: { slug: tagWord, name: tagWord } });
    const other = await database.client.category.create({
      data: { slug: categoryWord, name: `${categoryWord} games` },
    });
    const game = await makeGame({ tagIds: [tag.id], otherCategoryIds: [other.id] });

    expect(await searchSlugs(tagWord)).toEqual([game.slug]);
    expect(await searchSlugs(categoryWord)).toEqual([game.slug]);
  });

  it('ranks equal matches by popularity, then the Popular order', async () => {
    const term = word();
    const plain = await makeGame({ title: `${term} one` });
    const popular = await makeGame({ title: `${term} two` });
    const newest = await makeGame({ title: `${term} three` });
    await database.client.game.update({ where: { id: popular.id }, data: { popularityScore: 5 } });

    expect(await searchSlugs(term)).toEqual([popular.slug, newest.slug, plain.slug]);
  });

  it('matches stemmed words, quoted phrases and excluded words', async () => {
    const term = word();
    // The factory's descriptions say "Race cars"; these say nothing a search could match.
    const quiet = { shortDescription: 'A game.', longDescriptionHtml: '<p>A game.</p>' };
    const racing = await makeGame({ title: `${term} racing`, ...quiet });
    const parked = await makeGame({ title: `${term} parked cars`, ...quiet });

    expect(await searchSlugs(`${term} races`)).toEqual([racing.slug]);
    expect(await searchSlugs(`"parked ${term}"`)).toEqual([]);
    expect(await searchSlugs(`"${term} parked"`)).toEqual([parked.slug]);
    expect(await searchSlugs(`${term} -racing`)).toEqual([parked.slug]);
  });

  it('never returns a game the public cannot see', async () => {
    const term = word();
    const shown = await makeGame({ title: term });
    await makeGame({ title: term }, { publish: false });
    const disabled = await makeGame({ title: term });
    await adminPost(`/v1/admin/games/${disabled.id}/disable`, { reason: 'Broken.' });
    const binned = await makeGame({ title: term });
    await adminPost(`/v1/admin/games/${binned.id}/unpublish`);
    await testApp.app.inject({
      method: 'DELETE',
      url: `/v1/admin/games/${binned.id}`,
      cookies: admin.cookies,
      headers: admin.writeHeaders,
    });
    const unpublished = await makeGame({ title: term });
    await adminPost(`/v1/admin/games/${unpublished.id}/unpublish`);
    const noFiles = await makeGame({ title: term });
    await database.client.gameBuild.updateMany({
      where: { gameId: noFiles.id },
      data: { filesDeletedAt: new Date() },
    });

    const page = await search(term);

    expect(page.data.map((game) => game.slug)).toEqual([shown.slug]);
    expect(page.meta.total).toBe(1);
  });

  it('pages through the matches', async () => {
    const term = word();
    const games = [];
    for (let index = 0; index < 3; index += 1) {
      games.push(await makeGame({ title: `${term} ${index}` }));
    }

    const first = SearchBody.parse((await get(`/v1/search?q=${term}&pageSize=2`)).json());
    const second = SearchBody.parse((await get(`/v1/search?q=${term}&pageSize=2&page=2`)).json());
    const beyond = SearchBody.parse((await get(`/v1/search?q=${term}&pageSize=2&page=3`)).json());

    expect(first.meta).toEqual({ page: 1, pageSize: 2, total: 3, totalPages: 2 });
    expect([...first.data, ...second.data].map((game) => game.slug).sort()).toEqual(
      games.map((game) => game.slug).sort(),
    );
    expect(beyond.data).toEqual([]);
    expect(beyond.meta.total).toBe(3);
  });

  it('answers a missing, blank or stop-word query with an empty page', async () => {
    for (const url of ['/v1/search', '/v1/search?q=', '/v1/search?q=%20%20', '/v1/search?q=the']) {
      const response = await get(url);
      expect(response.statusCode, url).toBe(200);
      expect(SearchBody.parse(response.json())).toEqual({
        data: [],
        meta: { page: 1, pageSize: 24, total: 0, totalPages: 0 },
      });
    }
  });

  it('takes any special characters as text, without an error', async () => {
    const queries = [
      '"',
      "'",
      '&|!:*()<>',
      'a:*',
      '\\',
      '-',
      'or',
      '%_',
      '!!!',
      "'; DROP TABLE games; --",
      '<script>alert(1)</script>',
      'ünïcödé 日本語 🎮',
    ];
    for (const query of queries) {
      const page = await search(query);
      expect(Array.isArray(page.data), query).toBe(true);
    }
  });

  it('refuses a query that is too long or holds control characters', async () => {
    const tooLong = 'a'.repeat(SEARCH_QUERY_MAX_LENGTH + 1);
    for (const url of [
      `/v1/search?q=${tooLong}`,
      '/v1/search?q=car%00',
      '/v1/search/suggestions?q=car%0Arace',
    ]) {
      const response = await get(url);
      expect(response.statusCode, url).toBe(400);
      expect(ErrorBodySchema.parse(response.json()).error.code).toBe('VALIDATION_ERROR');
      expect(response.headers['cache-control']).toBe('no-store');
    }
  });

  it('refuses a page size above the maximum', async () => {
    expect((await get('/v1/search?q=car&pageSize=101')).statusCode).toBe(400);
  });
});

describe('GET /v1/search/suggestions', () => {
  it('suggests a game for a prefix and for a word with one letter missing', async () => {
    const term = word();
    const game = await makeGame({ title: `Puzzle ${term}` });
    const typo = `${term.slice(0, 4)}${term.slice(5)}`;

    expect(await suggestionSlugs(term)).toContain(game.slug);
    expect(await suggestionSlugs(term.slice(0, 4))).toContain(game.slug);
    expect((await suggestionSlugs(typo))[0]).toBe(game.slug);
  });

  it('gives at most eight, only public games, cached for a minute', async () => {
    const term = word();
    for (let index = 0; index < SEARCH_SUGGESTIONS_MAX + 1; index += 1) {
      await makeGame({ title: term });
    }
    const hiddenTerm = word();
    await makeGame({ title: hiddenTerm }, { publish: false });

    const response = await get(`/v1/search/suggestions?q=${term}`);

    expect(response.headers['cache-control']).toBe('public, max-age=60');
    expect(SearchSuggestionsSchema.parse(response.json()).data).toHaveLength(
      SEARCH_SUGGESTIONS_MAX,
    );
    expect(await suggestionSlugs(hiddenTerm)).toEqual([]);
  });

  it('gives none for a text shorter than two characters, and odd text does not fail', async () => {
    expect(await suggestionSlugs('')).toEqual([]);
    expect(await suggestionSlugs('a')).toEqual([]);
    for (const query of ['%_', "'\\", '<>', '🎮🎮']) {
      await suggestionSlugs(query);
    }
  });
});

describe('the search rate limit', () => {
  it('counts searches and suggestions together, per address', async () => {
    const limited = await buildTestApp({
      database: database.client,
      redis,
      environment: STORAGE_ENV,
      rateLimits: { ...ROOMY_LIMITS, search: { limit: 2, windowSeconds: 60, failClosed: false } },
    });
    try {
      const address = '203.0.113.40';
      expect((await get('/v1/search?q=car', address, limited)).statusCode).toBe(200);
      expect((await get('/v1/search/suggestions?q=car', address, limited)).statusCode).toBe(200);

      const third = await get('/v1/search?q=car', address, limited);
      expect(third.statusCode).toBe(429);
      expect(ErrorBodySchema.parse(third.json()).error.code).toBe('RATE_LIMITED');
      expect((await get('/v1/search?q=car', '203.0.113.41', limited)).statusCode).toBe(200);
      expect((await get('/v1/games', address, limited)).statusCode).toBe(200);
    } finally {
      await limited.close();
    }
  });
});
