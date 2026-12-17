/**
 * P3-BE-08: the public reads kept in Redis (kyp/backend/caching.md section 4, decision BE-0019) — the
 * homepage, the category tree, the first page of each unfiltered game list and the search suggestions. A
 * second read does not touch the database; a change the public sees makes the read stale at once, through the
 * cache invalidator; a change that does not show there keeps it; with Redis down every read still answers.
 */
import { createQueryCountingClient, type QueryCountingClient } from '@zappyo/database/testing';
import { seedHomepageSections } from '@zappyo/database/seed';
import {
  dataOf,
  listOf,
  PublicCategoryListItemSchema,
  PublicGameSummarySchema,
  PublicHomepageSchema,
  SearchSuggestionsSchema,
  SETTINGS_DEFAULTS,
  SUPER_ADMIN_ROLE_KEY,
} from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { createReadyGame } from '#test/helpers/factories/index.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

import { CACHED_READS } from './cached-reads.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');
const CategoriesBody = dataOf(z.array(PublicCategoryListItemSchema));
const GamesBody = listOf(PublicGameSummarySchema);

let counting: QueryCountingClient;
let testApp: TestApp;
let admin: SignedInAdmin;
let categoryId: string;
let categorySlug: string;

/** Lower-case letters only, so a title is one searchable word. */
function word(): string {
  return Array.from({ length: 10 }, () =>
    String.fromCodePoint(97 + Math.floor(Math.random() * 26)),
  ).join('');
}

beforeAll(async () => {
  counting = createQueryCountingClient(database.url);
  testApp = await buildTestApp({ database: counting.client, redis, environment: STORAGE_ENV });
  admin = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
  categorySlug = `racing-${word()}`;
  categoryId = (
    await database.client.category.create({
      data: { slug: categorySlug, name: 'Racing', isFeatured: true },
    })
  ).id;
  await seedHomepageSections(database.client);
});

afterAll(async () => {
  await testApp.close();
  await counting.client.$disconnect();
});

async function sent(
  method: 'POST' | 'PATCH' | 'PUT',
  url: string,
  payload?: object,
): Promise<void> {
  const response = await testApp.app.inject({
    method,
    url,
    cookies: admin.cookies,
    headers: admin.writeHeaders,
    ...(payload === undefined ? {} : { payload }),
  });
  expect(response.statusCode, response.body).toBeLessThan(300);
}

/** Saves the `player` settings group through the admin API, as an admin would. */
async function savePlayerSettings(ratingMinimumVotes: number): Promise<void> {
  const current = await testApp.app.inject({
    method: 'GET',
    url: '/v1/admin/settings/player',
    cookies: admin.cookies,
  });
  const { updatedAt } = z
    .object({ data: z.object({ updatedAt: z.string() }) })
    .parse(current.json()).data;
  await sent('PUT', '/v1/admin/settings/player', {
    values: { ...SETTINGS_DEFAULTS.player, ratingMinimumVotes },
    updatedAt,
  });
}

/** A game published through the API, titled with one new word. */
async function publishedGame(): Promise<{ id: string; slug: string; title: string }> {
  const title = word();
  const game = await createReadyGame(database.client, {
    adminUserId: admin.adminUserId,
    categoryId,
    title,
  });
  await sent('POST', `/v1/admin/games/${game.id}/publish`);
  return { ...game, title };
}

async function read(url: string): Promise<unknown> {
  const response = await testApp.app.inject({ method: 'GET', url });
  expect(response.statusCode, response.body).toBe(200);
  return response.json();
}

/** Reads `url` and gives how many statements the database ran for it. */
async function statementsFor(url: string): Promise<number> {
  counting.reset();
  await read(url);
  return counting.count();
}

const CACHED_URLS = [
  '/v1/homepage',
  '/v1/categories',
  '/v1/games',
  '/v1/games?sort=new',
  '/v1/games?sort=trending&pageSize=12',
];

async function homepageNewTitles(): Promise<string[]> {
  const sections = PublicHomepageSchema.parse(await read('/v1/homepage')).data;
  const section = sections.find((item) => item.type === 'NEW');
  return section !== undefined && 'games' in section ? section.games.map((game) => game.title) : [];
}

async function newListTitles(): Promise<string[]> {
  return GamesBody.parse(await read('/v1/games?sort=new')).data.map((game) => game.title);
}

async function categoryCount(): Promise<number | undefined> {
  const tree = CategoriesBody.parse(await read('/v1/categories')).data;
  return tree.find((item) => item.slug === categorySlug)?.gamesCount;
}

async function suggestedTitles(text: string): Promise<string[]> {
  const body = SearchSuggestionsSchema.parse(
    await read(`/v1/search/suggestions?q=${encodeURIComponent(text)}`),
  );
  return body.data.map((game) => game.title);
}

describe('cached public reads', () => {
  it('answer the second read from Redis, without the database', async () => {
    const game = await publishedGame();
    const suggestionUrl = `/v1/search/suggestions?q=${game.title.slice(0, 6)}`;
    for (const url of [...CACHED_URLS, suggestionUrl]) {
      const first = await read(url);
      expect(await statementsFor(url), url).toBe(0);
      expect(await read(url), url).toEqual(first);
    }
  });

  it('still read the database for later pages and filtered lists', async () => {
    await publishedGame();
    for (const url of [
      '/v1/games?page=2',
      `/v1/games?category=${categorySlug}`,
      '/v1/games?device=PHONE',
      '/v1/search?q=game',
    ]) {
      await read(url);
      expect(await statementsFor(url), url).toBeGreaterThan(0);
    }
  });

  it('keep each value for its time limit, under a versioned key without the search text', async () => {
    const game = await publishedGame();
    const text = game.title.slice(0, 7);
    for (const url of [...CACHED_URLS, `/v1/search/suggestions?q=${text}`]) {
      await read(url);
    }
    const reads = [
      [CACHED_READS.homepage, 'homepage:v*'],
      [CACHED_READS.categories, 'categories:v*'],
      [CACHED_READS.gameLists, 'games:list:new:24:v*'],
      [CACHED_READS.suggestions, 'search:suggest:*:v*'],
    ] as const;
    for (const [cachedRead, pattern] of reads) {
      const keys = await redis.client.keys(redis.keys.key('cache', pattern));
      expect(keys.length, pattern).toBeGreaterThan(0);
      for (const key of keys) {
        const ttl = await redis.client.ttl(key);
        expect(ttl, key).toBeGreaterThan(0);
        expect(ttl, key).toBeLessThanOrEqual(cachedRead.ttlSeconds);
        expect(key).not.toContain(text);
      }
    }
  });

  it('show a newly published game at once on every read', async () => {
    const before = await publishedGame();
    const countBefore = await categoryCount();
    await homepageNewTitles();
    await newListTitles();
    expect(await suggestedTitles(before.title)).toContain(before.title);

    const game = await publishedGame();

    expect(await categoryCount()).toBe((countBefore ?? 0) + 1);
    expect(await newListTitles()).toContain(game.title);
    expect(await homepageNewTitles()).toContain(game.title);
    expect(await suggestedTitles(game.title)).toContain(game.title);
  });

  it('drop an unpublished game at once, suggestions included', async () => {
    const game = await publishedGame();
    expect(await suggestedTitles(game.title)).toContain(game.title);
    expect(await newListTitles()).toContain(game.title);

    await sent('POST', `/v1/admin/games/${game.id}/unpublish`);

    expect(await suggestedTitles(game.title)).not.toContain(game.title);
    expect(await newListTitles()).not.toContain(game.title);
    expect(await homepageNewTitles()).not.toContain(game.title);
  });

  it('show a category rename and a homepage section change at once', async () => {
    await publishedGame();
    await read('/v1/categories');
    await read('/v1/homepage');
    const category = await database.client.category.findUniqueOrThrow({
      where: { id: categoryId },
    });
    const name = `Racing ${word()}`;
    await sent('PATCH', `/v1/admin/categories/${categoryId}`, {
      name,
      updatedAt: category.updatedAt.toISOString(),
    });
    const tree = CategoriesBody.parse(await read('/v1/categories')).data;
    expect(tree.find((item) => item.slug === categorySlug)?.name).toBe(name);

    const section = await database.client.homepageSection.findFirstOrThrow({
      where: { type: 'NEW' },
    });
    const title = `Fresh ${word()}`;
    await sent('PATCH', `/v1/admin/homepage/sections/${section.id}`, {
      title,
      updatedAt: section.updatedAt.toISOString(),
    });
    const sections = PublicHomepageSchema.parse(await read('/v1/homepage')).data;
    expect(sections.find((item) => item.type === 'NEW')?.title).toBe(title);
  });

  it('show a saved rating minimum at once on the cached game lists (the player settings read)', async () => {
    const game = await publishedGame();
    await database.client.game.update({
      where: { id: game.id },
      data: { likesCount: 4, dislikesCount: 1 },
    });
    await savePlayerSettings(10);
    const ratingOnList = async (): Promise<unknown> =>
      GamesBody.parse(await read('/v1/games?sort=new')).data.find((tile) => tile.slug === game.slug)
        ?.rating;
    expect(await ratingOnList()).toBeNull();

    await savePlayerSettings(0);

    expect(await ratingOnList()).toEqual({ likes: 4, dislikes: 1, likePercent: 80 });
  });

  it('keep reads a change does not touch: a description edit leaves the lists and homepage cached', async () => {
    const game = await publishedGame();
    for (const url of CACHED_URLS) {
      await read(url);
    }
    const row = await database.client.game.findUniqueOrThrow({ where: { id: game.id } });
    await sent('PATCH', `/v1/admin/games/${game.id}`, {
      longDescriptionHtml: '<p>New words.</p>',
      updatedAt: row.updatedAt.toISOString(),
    });
    for (const url of CACHED_URLS) {
      expect(await statementsFor(url), url).toBe(0);
    }
  });
});

describe('cached public reads with Redis down', () => {
  it('still answer every read from the database', async () => {
    const game = await publishedGame();
    const down = await buildTestApp({ database: database.client, environment: STORAGE_ENV });
    try {
      for (const url of [...CACHED_URLS, `/v1/search/suggestions?q=${game.title}`]) {
        const response = await down.app.inject({ method: 'GET', url });
        expect(response.statusCode, `${url} ${response.body}`).toBe(200);
      }
      const newest = GamesBody.parse(
        (await down.app.inject({ method: 'GET', url: '/v1/games?sort=new' })).json(),
      );
      expect(newest.data.map((item) => item.title)).toContain(game.title);
    } finally {
      await down.close();
    }
  });
});
