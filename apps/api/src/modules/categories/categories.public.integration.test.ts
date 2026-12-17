/**
 * P3-BE-03: the public category routes against a real database — only visible categories under visible
 * parents, the page with its parents, and a public game count that follows every publish, unpublish,
 * re-categorise, disable, bin and restore done through the admin routes, and always equals the public list.
 */
import { randomBytes } from 'node:crypto';

import {
  dataOf,
  ErrorBodySchema,
  listOf,
  PublicCategorySchema,
  PublicCategoryTreeSchema,
  PublicGameSummarySchema,
  SUPER_ADMIN_ROLE_KEY,
} from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { createReadyGame } from '#test/helpers/factories/index.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { forgetCachedReads } from '#test/helpers/cached-reads.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');
const CategoryBody = dataOf(PublicCategorySchema);
const GamesBody = listOf(PublicGameSummarySchema);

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

async function adminCall(method: 'POST' | 'PATCH' | 'DELETE', url: string, payload?: object) {
  const response = await testApp.app.inject({
    method,
    url,
    cookies: admin.cookies,
    headers: admin.writeHeaders,
    ...(payload === undefined ? {} : { payload }),
  });
  expect(response.statusCode, `${method} ${url}: ${response.body}`).toBeLessThan(300);
  return response;
}

interface CategoryOptions {
  parentId?: string;
  isVisible?: boolean;
  deletedAt?: Date;
  sortOrder?: number;
  descriptionHtml?: string;
  colorHue?: number;
}

async function createCategory(options: CategoryOptions = {}) {
  const id = unique();
  const category = await database.client.category.create({
    data: { slug: `category-${id}`, name: `Category ${id}`, ...options },
  });
  // Made in the database, not through the API: the cached tree would not know it yet.
  await forgetCachedReads(redis);
  return category;
}

async function createImage() {
  return database.client.mediaAsset.create({
    data: {
      kind: 'IMAGE',
      status: 'READY',
      storagePrefix: `media/${unique()}/`,
      originalFileName: 'image.png',
      mimeType: 'image/png',
      sizeBytes: 100n,
      checksumSha256: '0'.repeat(64),
      variants: [{ format: 'webp', width: 64, height: 64, sizeBytes: 50, key: 'media/c.webp' }],
    },
  });
}

/** The public tree, as `slug → item`, for the categories a test made. */
async function treeOf(slugs: readonly string[]) {
  const response = await get('/v1/categories');
  expect(response.statusCode, response.body).toBe(200);
  return PublicCategoryTreeSchema.parse(response.json()).data.filter((item) =>
    slugs.includes(item.slug),
  );
}

async function countOf(slug: string): Promise<number | undefined> {
  return (await treeOf([slug]))[0]?.gamesCount;
}

async function listedTotal(slug: string): Promise<number> {
  return GamesBody.parse((await get(`/v1/games?category=${slug}`)).json()).meta.total;
}

describe('GET /v1/categories', () => {
  it('gives the visible categories in tree order, cached for five minutes', async () => {
    const icon = await createImage();
    const top = await createCategory({ sortOrder: 0, colorHue: 200 });
    await database.client.category.update({
      where: { id: top.id },
      data: { iconMediaId: icon.id },
    });
    const second = await createCategory({ parentId: top.id, sortOrder: 1 });
    const first = await createCategory({ parentId: top.id, sortOrder: 0 });
    const grandchild = await createCategory({ parentId: first.id });
    const hidden = await createCategory({ parentId: top.id, isVisible: false });
    const underHidden = await createCategory({ parentId: hidden.id });
    const deleted = await createCategory({ deletedAt: new Date() });
    const slugs = [top, second, first, grandchild, hidden, underHidden, deleted].map((c) => c.slug);

    const response = await get('/v1/categories');
    expect(response.headers['cache-control']).toBe('public, max-age=300');

    const tree = await treeOf(slugs);
    expect(tree.map((item) => [item.slug, item.depth, item.parentSlug])).toEqual([
      [top.slug, 1, null],
      [first.slug, 2, top.slug],
      [grandchild.slug, 3, first.slug],
      [second.slug, 2, top.slug],
    ]);
    expect(tree[0]).toMatchObject({ name: top.name, colorHue: 200, gamesCount: 0 });
    expect(tree[0]?.iconUrl).toMatch(/\/media\/c\.webp$/);
    expect(tree[1]?.iconUrl).toBeNull();
  });
});

describe('GET /v1/categories/{slug}', () => {
  it('gives the page text, banner and parents, top first', async () => {
    const banner = await createImage();
    const top = await createCategory();
    const middle = await createCategory({ parentId: top.id });
    const leaf = await createCategory({
      parentId: middle.id,
      descriptionHtml: '<p>Fast cars.</p>',
    });
    await database.client.category.update({
      where: { id: leaf.id },
      data: { bannerMediaId: banner.id },
    });

    const response = await get(`/v1/categories/${leaf.slug}`);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers['cache-control']).toBe('public, max-age=300');
    const body = CategoryBody.parse(response.json()).data;
    expect(body).toMatchObject({
      slug: leaf.slug,
      depth: 3,
      parentSlug: middle.slug,
      descriptionHtml: '<p>Fast cars.</p>',
      ancestors: [
        { slug: top.slug, name: top.name },
        { slug: middle.slug, name: middle.name },
      ],
    });
    expect(body.bannerUrl).toMatch(/\/media\/c\.webp$/);
    // The page's own id is public since Phase 7 (`category_view` names it, decision 0030).
    expect(body.id).toBe(leaf.id);
  });

  it.each([
    ['a hidden category', { isVisible: false }],
    ['a category in the bin', { deletedAt: new Date() }],
  ])('answers 404 for %s, without caching', async (_name, options) => {
    const category = await createCategory(options);
    const response = await get(`/v1/categories/${category.slug}`);
    expect(response.statusCode, response.body).toBe(404);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(ErrorBodySchema.parse(response.json()).error.code).toBe('NOT_FOUND');
  });

  it('answers 404 under a hidden parent, for an unknown slug, and 400 for a value that is not a slug', async () => {
    const hidden = await createCategory({ isVisible: false });
    const child = await createCategory({ parentId: hidden.id });
    expect((await get(`/v1/categories/${child.slug}`)).statusCode).toBe(404);
    expect((await get(`/v1/categories/category-${unique()}`)).statusCode).toBe(404);
    expect((await get('/v1/categories/Not%20A%20Slug')).statusCode).toBe(400);
  });
});

describe('the public game count of a category', () => {
  it('follows publish, re-categorise, disable, bin, restore and unpublish, and equals the list', async () => {
    const racing = await createCategory();
    const puzzle = await createCategory();
    const game = await createReadyGame(database.client, {
      adminUserId: admin.adminUserId,
      categoryId: racing.id,
    });
    const other = await createReadyGame(database.client, {
      adminUserId: admin.adminUserId,
      categoryId: racing.id,
    });
    const base = `/v1/admin/games/${game.id}`;

    async function expectCounts(racingCount: number, puzzleCount: number) {
      expect(await countOf(racing.slug)).toBe(racingCount);
      expect(await countOf(puzzle.slug)).toBe(puzzleCount);
      expect(await listedTotal(racing.slug)).toBe(racingCount);
      expect(await listedTotal(puzzle.slug)).toBe(puzzleCount);
    }

    await expectCounts(0, 0);
    await adminCall('POST', `${base}/publish`);
    await adminCall('POST', `/v1/admin/games/${other.id}/publish`);
    await expectCounts(2, 0);

    const row = await database.client.game.findUniqueOrThrow({ where: { id: game.id } });
    await adminCall('PATCH', base, {
      categoryIds: [puzzle.id],
      primaryCategoryId: puzzle.id,
      updatedAt: row.updatedAt.toISOString(),
    });
    await expectCounts(1, 1);

    await adminCall('POST', `${base}/disable`, { reason: 'Broken on phones.' });
    await expectCounts(1, 0);
    await adminCall('POST', `${base}/enable`, { reason: 'Fixed.' });
    await expectCounts(1, 1);

    await adminCall('DELETE', base);
    await expectCounts(1, 0);
    await adminCall('POST', `${base}/restore`);
    await expectCounts(1, 1);

    await adminCall('POST', `${base}/unpublish`);
    await expectCounts(1, 0);
  });

  it('gives an empty category an empty list, not an error', async () => {
    const empty = await createCategory();
    const response = await get(`/v1/games?category=${empty.slug}`);
    expect(response.statusCode, response.body).toBe(200);
    expect(GamesBody.parse(response.json())).toEqual({
      data: [],
      meta: { page: 1, pageSize: 24, total: 0, totalPages: 0 },
    });
  });
});
