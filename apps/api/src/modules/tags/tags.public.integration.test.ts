/**
 * P3-BE-03: the public tag routes against a real database — only visible tags, most used first, the counts of
 * public games (overall, and within a category for its tag pills), pages, and `404` for a hidden tag.
 */
import { randomBytes } from 'node:crypto';

import {
  dataOf,
  ErrorBodySchema,
  listOf,
  PublicTagSchema,
  SUPER_ADMIN_ROLE_KEY,
} from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { createReadyGame } from '#test/helpers/factories/index.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');
const TagsBody = listOf(PublicTagSchema);
const TagBody = dataOf(PublicTagSchema);

let testApp: TestApp;
let admin: SignedInAdmin;

beforeAll(async () => {
  testApp = await buildTestApp({ database: database.client, redis, environment: STORAGE_ENV });
  admin = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
});

afterAll(async () => {
  await testApp.close();
});

function unique(): string {
  return randomBytes(5).toString('hex');
}

function get(url: string) {
  return testApp.app.inject({ method: 'GET', url });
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

async function createTag(options: { name?: string; isVisible?: boolean; deletedAt?: Date } = {}) {
  const id = unique();
  return database.client.tag.create({
    data: { slug: `tag-${id}`, name: `Tag ${id}`, ...options },
  });
}

async function createCategory(options: { isVisible?: boolean } = {}) {
  const id = unique();
  return database.client.category.create({
    data: { slug: `category-${id}`, name: `Category ${id}`, ...options },
  });
}

/** A published game with these tags, in this category. */
async function publishGame(categoryId: string, tagIds: readonly string[]) {
  const game = await createReadyGame(database.client, {
    adminUserId: admin.adminUserId,
    categoryId,
    tagIds,
  });
  await adminPost(`/v1/admin/games/${game.id}/publish`);
  return game;
}

/** The listed tags a test made, in the order of the answer. */
async function listed(url: string, slugs: readonly string[]) {
  const response = await get(url);
  expect(response.statusCode, response.body).toBe(200);
  return TagsBody.parse(response.json())
    .data.filter((tag) => slugs.includes(tag.slug))
    .map((tag) => [tag.slug, tag.gamesCount]);
}

describe('GET /v1/tags', () => {
  it('lists visible tags, most used first, with public game counts, cached for a minute', async () => {
    const category = await createCategory();
    const [busy, quiet, unused, hidden, binned] = await Promise.all([
      createTag(),
      createTag(),
      createTag(),
      createTag({ isVisible: false }),
      createTag({ deletedAt: new Date() }),
    ]);
    await publishGame(category.id, [busy.id, quiet.id, hidden.id]);
    await publishGame(category.id, [busy.id]);
    const disabled = await publishGame(category.id, [quiet.id]);
    await adminPost(`/v1/admin/games/${disabled.id}/disable`, { reason: 'Broken.' });
    const slugs = [busy, quiet, unused, hidden, binned].map((tag) => tag.slug);

    const response = await get('/v1/tags?pageSize=100');
    expect(response.headers['cache-control']).toBe('public, max-age=60');
    expect(await listed('/v1/tags?pageSize=100', slugs)).toEqual([
      [busy.slug, 2],
      [quiet.slug, 1],
      [unused.slug, 0],
    ]);
    // Names are "Tag " and lowercase hex, so every collation orders them the same way.
    const byName = [busy, quiet, unused].sort((a, b) => (a.name < b.name ? -1 : 1));
    const sorted = await listed('/v1/tags?pageSize=100&sort=name', slugs);
    expect(sorted.map(([slug]) => slug)).toEqual(byName.map((tag) => tag.slug));
  });

  it('lists the tags of a category’s public games, counted in that category', async () => {
    const racing = await createCategory();
    const puzzle = await createCategory();
    const [fast, cars, logic, hidden] = await Promise.all([
      createTag(),
      createTag(),
      createTag(),
      createTag({ isVisible: false }),
    ]);
    await publishGame(racing.id, [fast.id, cars.id, hidden.id]);
    await publishGame(racing.id, [cars.id]);
    await publishGame(puzzle.id, [logic.id, fast.id]);
    // A draft in the category counts for nothing.
    await createReadyGame(database.client, {
      adminUserId: admin.adminUserId,
      categoryId: racing.id,
      tagIds: [logic.id],
    });
    const slugs = [fast, cars, logic, hidden].map((tag) => tag.slug);

    const response = await get(`/v1/tags?category=${racing.slug}`);
    const body = TagsBody.parse(response.json());
    expect(body.data.map((tag) => [tag.slug, tag.gamesCount])).toEqual([
      [cars.slug, 2],
      [fast.slug, 1],
    ]);
    expect(body.meta).toEqual({ page: 1, pageSize: 24, total: 2, totalPages: 1 });
    expect(await listed(`/v1/tags?category=${racing.slug}&pageSize=1&page=2`, slugs)).toEqual([
      [fast.slug, 1],
    ]);
    expect(await listed(`/v1/tags?category=${puzzle.slug}&sort=-name`, slugs)).toHaveLength(2);

    const hiddenCategory = await createCategory({ isVisible: false });
    await publishGame(hiddenCategory.id, [fast.id]);
    expect(
      TagsBody.parse((await get(`/v1/tags?category=${hiddenCategory.slug}`)).json()).data,
    ).toEqual([]);
    expect(
      TagsBody.parse((await get(`/v1/tags?category=category-${unique()}`)).json()).data,
    ).toEqual([]);
  });

  it.each([
    ['an unknown order', 'sort=popular'],
    ['a category that is not a slug', 'category=Not%20A%20Slug'],
    ['a page size over the maximum', 'pageSize=101'],
  ])('answers 400 for %s', async (_name, query) => {
    const response = await get(`/v1/tags?${query}`);
    expect(response.statusCode, response.body).toBe(400);
    expect(ErrorBodySchema.parse(response.json()).error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /v1/tags/{slug}', () => {
  it('gives a visible tag with its public game count', async () => {
    const category = await createCategory();
    const tag = await createTag({ name: 'Three D' });
    await database.client.tag.update({
      where: { id: tag.id },
      data: { description: 'Games in three dimensions.', isIndexable: false },
    });
    await publishGame(category.id, [tag.id]);

    const response = await get(`/v1/tags/${tag.slug}`);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers['cache-control']).toBe('public, max-age=60');
    expect(TagBody.parse(response.json()).data).toEqual({
      slug: tag.slug,
      name: 'Three D',
      description: 'Games in three dimensions.',
      isIndexable: false,
      gamesCount: 1,
    });
  });

  it.each([
    ['a hidden tag', { isVisible: false }],
    ['a tag in the bin', { deletedAt: new Date() }],
  ])('answers 404 for %s, without caching', async (_name, options) => {
    const tag = await createTag(options);
    const response = await get(`/v1/tags/${tag.slug}`);
    expect(response.statusCode, response.body).toBe(404);
    expect(response.headers['cache-control']).toBe('no-store');
  });
});
