/**
 * P4-BE-03: redirects against a real database — automatic 301s when a public address moves (a game,
 * category, tag or collection slug change, a category or tag merge), saved in the same transaction; a slug
 * changed back leaves no loop; manual redirects with path normalising, chain collapse and loop, live-page
 * and duplicate refusal; the public lookup with its cached misses and its hit count.
 */
import { randomBytes } from 'node:crypto';

import {
  AdminRedirectSchema,
  dataOf,
  ErrorBodySchema,
  listOf,
  RedirectResolutionSchema,
  SUPER_ADMIN_ROLE_KEY,
  type AdminRedirect,
} from '@zappyo/validation';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { createReadyGame } from '#test/helpers/factories/index.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');
const RedirectBody = dataOf(AdminRedirectSchema);
const RedirectList = listOf(AdminRedirectSchema);
const ResolutionBody = dataOf(RedirectResolutionSchema);

let testApp: TestApp;
let admin: SignedInAdmin;
let categoryId: string;

beforeAll(async () => {
  testApp = await buildTestApp({ database: database.client, redis, environment: STORAGE_ENV });
  admin = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
  categoryId = (
    await database.client.category.create({ data: { slug: `rd-${unique()}`, name: 'Racing' } })
  ).id;
});

afterAll(async () => {
  await testApp.close();
});

beforeEach(() => {
  testApp.cacheRefreshes.length = 0;
});

function unique(): string {
  return randomBytes(5).toString('hex');
}

function send(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  url: string,
  payload?: object,
  as = admin,
) {
  return testApp.app.inject({
    method,
    url,
    cookies: as.cookies,
    headers: method === 'GET' ? {} : as.writeHeaders,
    ...(payload === undefined ? {} : { payload }),
  });
}

function ok(response: Awaited<ReturnType<typeof send>>, status = 200) {
  expect(response.statusCode, response.body).toBe(status);
  return response;
}

function errorCode(response: Awaited<ReturnType<typeof send>>): string {
  return ErrorBodySchema.parse(response.json()).error.code;
}

async function resolve(path: string) {
  const response = await testApp.app.inject({
    method: 'GET',
    url: `/v1/seo/redirects/resolve?path=${encodeURIComponent(path)}`,
  });
  expect(response.statusCode, response.body).toBe(200);
  return ResolutionBody.parse(response.json()).data;
}

async function redirectFrom(fromPath: string) {
  return database.client.urlRedirect.findUnique({ where: { fromPath } });
}

async function createRedirect(body: object): Promise<AdminRedirect> {
  return RedirectBody.parse(ok(await send('POST', '/v1/admin/redirects', body), 201).json()).data;
}

async function publishedGame(title = 'Moving Game') {
  const game = await createReadyGame(database.client, {
    adminUserId: admin.adminUserId,
    categoryId,
    title,
  });
  ok(await send('POST', `/v1/admin/games/${game.id}/publish`));
  testApp.cacheRefreshes.length = 0;
  return database.client.game.findUniqueOrThrow({ where: { id: game.id } });
}

async function renameGame(gameId: string, slug: string) {
  const game = await database.client.game.findUniqueOrThrow({ where: { id: gameId } });
  return send('PATCH', `/v1/admin/games/${gameId}`, {
    updatedAt: game.updatedAt.toISOString(),
    slug,
  });
}

describe('automatic redirects', () => {
  it('a published game’s new slug leaves a 301 from its old address, saved with the change', async () => {
    const game = await publishedGame();
    const newSlug = `moved-${unique()}`;
    ok(await renameGame(game.id, newSlug));

    const stored = await redirectFrom(`/games/${game.slug}`);
    expect(stored).toMatchObject({
      toPath: `/games/${newSlug}`,
      statusCode: 301,
      isAutomatic: true,
    });
    expect(await resolve(`/games/${game.slug}`)).toEqual({
      toPath: `/games/${newSlug}`,
      statusCode: 301,
    });
    expect(testApp.cacheRefreshes.flat()).toContain('seo');
  });

  it('a save that fails leaves no redirect (same transaction)', async () => {
    const game = await publishedGame();
    const other = await publishedGame('Other Game');
    // The slug check refuses the save; nothing of it stays.
    const response = await renameGame(game.id, other.slug);
    expect(response.statusCode).toBe(409);
    expect(await redirectFrom(`/games/${game.slug}`)).toBeNull();
  });

  it('a game never published leaves no redirect', async () => {
    const draft = await createReadyGame(database.client, {
      adminUserId: admin.adminUserId,
      categoryId,
      title: 'Draft Game',
    });
    ok(await renameGame(draft.id, `draft-${unique()}`));
    expect(await redirectFrom(`/games/${draft.slug}`)).toBeNull();
  });

  it('a slug changed back leaves no loop, and an older redirect follows to the newest address', async () => {
    const game = await publishedGame();
    const first = game.slug;
    const second = `second-${unique()}`;
    const third = `third-${unique()}`;
    ok(await renameGame(game.id, second));
    ok(await renameGame(game.id, third));
    // A→C, B→C: no chain through B.
    expect((await redirectFrom(`/games/${first}`))?.toPath).toBe(`/games/${third}`);
    expect((await redirectFrom(`/games/${second}`))?.toPath).toBe(`/games/${third}`);

    ok(await renameGame(game.id, first));
    expect(await redirectFrom(`/games/${first}`)).toBeNull();
    expect((await redirectFrom(`/games/${second}`))?.toPath).toBe(`/games/${first}`);
    expect((await redirectFrom(`/games/${third}`))?.toPath).toBe(`/games/${first}`);
    expect(await resolve(`/games/${first}`)).toBeNull();
  });

  it('a visible category’s new slug, and a merge, redirect to the new address', async () => {
    const category = await database.client.category.create({
      data: { slug: `cat-${unique()}`, name: 'Old name' },
    });
    const newSlug = `cat-${unique()}`;
    ok(
      await send('PATCH', `/v1/admin/categories/${category.id}`, {
        updatedAt: category.updatedAt.toISOString(),
        slug: newSlug,
      }),
    );
    expect((await redirectFrom(`/category/${category.slug}`))?.toPath).toBe(`/category/${newSlug}`);
    expect(testApp.cacheRefreshes.flat()).toContain('seo');

    const target = await database.client.category.create({
      data: { slug: `cat-${unique()}`, name: 'Target' },
    });
    ok(
      await send('POST', `/v1/admin/categories/${category.id}/merge`, {
        targetCategoryId: target.id,
      }),
    );
    // Both earlier addresses now lead to the target.
    expect((await redirectFrom(`/category/${newSlug}`))?.toPath).toBe(`/category/${target.slug}`);
    expect((await redirectFrom(`/category/${category.slug}`))?.toPath).toBe(
      `/category/${target.slug}`,
    );
  });

  it('a category deleted into another redirects to it; a hidden one leaves nothing', async () => {
    const source = await database.client.category.create({
      data: { slug: `cat-${unique()}`, name: 'Going' },
    });
    const target = await database.client.category.create({
      data: { slug: `cat-${unique()}`, name: 'Staying' },
    });
    ok(
      await send('DELETE', `/v1/admin/categories/${source.id}?targetCategoryId=${target.id}`),
      204,
    );
    expect((await redirectFrom(`/category/${source.slug}`))?.toPath).toBe(
      `/category/${target.slug}`,
    );

    const hidden = await database.client.category.create({
      data: { slug: `cat-${unique()}`, name: 'Hidden', isVisible: false },
    });
    ok(
      await send('PATCH', `/v1/admin/categories/${hidden.id}`, {
        updatedAt: hidden.updatedAt.toISOString(),
        slug: `cat-${unique()}`,
      }),
    );
    expect(await redirectFrom(`/category/${hidden.slug}`)).toBeNull();
  });

  it('a visible tag’s new slug and a tag merge redirect', async () => {
    const tag = await database.client.tag.create({ data: { slug: `tag-${unique()}`, name: 'A' } });
    const newSlug = `tag-${unique()}`;
    ok(
      await send('PATCH', `/v1/admin/tags/${tag.id}`, {
        updatedAt: tag.updatedAt.toISOString(),
        slug: newSlug,
      }),
    );
    expect((await redirectFrom(`/tag/${tag.slug}`))?.toPath).toBe(`/tag/${newSlug}`);

    const target = await database.client.tag.create({
      data: { slug: `tag-${unique()}`, name: 'B' },
    });
    ok(await send('POST', `/v1/admin/tags/${tag.id}/merge`, { targetTagId: target.id }));
    expect((await redirectFrom(`/tag/${newSlug}`))?.toPath).toBe(`/tag/${target.slug}`);
    expect((await redirectFrom(`/tag/${tag.slug}`))?.toPath).toBe(`/tag/${target.slug}`);
  });

  it('a published collection’s new slug redirects; a draft’s does not', async () => {
    const published = await database.client.collection.create({
      data: {
        slug: `col-${unique()}`,
        title: 'Best',
        status: 'PUBLISHED',
        publishedAt: new Date(),
      },
    });
    const newSlug = `col-${unique()}`;
    ok(
      await send('PATCH', `/v1/admin/collections/${published.id}`, {
        updatedAt: published.updatedAt.toISOString(),
        slug: newSlug,
      }),
    );
    expect((await redirectFrom(`/collection/${published.slug}`))?.toPath).toBe(
      `/collection/${newSlug}`,
    );

    const draft = await database.client.collection.create({
      data: { slug: `col-${unique()}`, title: 'Draft' },
    });
    ok(
      await send('PATCH', `/v1/admin/collections/${draft.id}`, {
        updatedAt: draft.updatedAt.toISOString(),
        slug: `col-${unique()}`,
      }),
    );
    expect(await redirectFrom(`/collection/${draft.slug}`)).toBeNull();
  });

  it('a new item at an address removes the automatic redirect from it', async () => {
    const tag = await database.client.tag.create({ data: { slug: `tag-${unique()}`, name: 'C' } });
    const moved = `tag-${unique()}`;
    ok(
      await send('PATCH', `/v1/admin/tags/${tag.id}`, {
        updatedAt: tag.updatedAt.toISOString(),
        slug: moved,
      }),
    );
    expect(await redirectFrom(`/tag/${tag.slug}`)).not.toBeNull();
    ok(await send('POST', '/v1/admin/tags', { name: 'New C', slug: tag.slug }), 201);
    expect(await redirectFrom(`/tag/${tag.slug}`)).toBeNull();
  });
});

describe('manual redirects', () => {
  it('normalises the paths, defaults to 301, audits and refreshes seo', async () => {
    const id = unique();
    const created = await createRedirect({ fromPath: ` /Old-${id}/ `, toPath: `/new-${id}` });
    expect(created).toMatchObject({
      fromPath: `/old-${id}`,
      toPath: `/new-${id}`,
      statusCode: 301,
      source: 'manual',
      hitCount: 0,
      lastHitAt: null,
    });
    expect(testApp.cacheRefreshes).toEqual([['seo']]);
    const logged = await database.client.auditLog.findFirst({
      where: { action: 'redirects.created', entityId: created.id },
    });
    expect(logged).not.toBeNull();
  });

  it('collapses a chain to the final target, and moves redirects that pointed at the source', async () => {
    const id = unique();
    await createRedirect({ fromPath: `/b-${id}`, toPath: `/c-${id}` });
    const toB = await createRedirect({ fromPath: `/x-${id}`, toPath: `/a-${id}` });
    // A→B while B→C is stored as A→C.
    const a = await createRedirect({ fromPath: `/a-${id}`, toPath: `/b-${id}`, statusCode: 302 });
    expect(a).toMatchObject({ toPath: `/c-${id}`, statusCode: 302 });
    // X→A now leads straight to C.
    expect((await redirectFrom(toB.fromPath))?.toPath).toBe(`/c-${id}`);
  });

  it('refuses a loop (A→B→A and A→A)', async () => {
    const id = unique();
    await createRedirect({ fromPath: `/a-${id}`, toPath: `/b-${id}` });
    const loop = await send('POST', '/v1/admin/redirects', {
      fromPath: `/b-${id}`,
      toPath: `/a-${id}`,
    });
    expect(loop.statusCode).toBe(422);
    expect(errorCode(loop)).toBe('REDIRECT_LOOP');
    const self = await send('POST', '/v1/admin/redirects', {
      fromPath: `/s-${id}`,
      toPath: `/S-${id}/`,
    });
    expect(self.statusCode).toBe(422);
  });

  it('refuses a redirect from a live page or a second one from the same path', async () => {
    const game = await publishedGame();
    for (const fromPath of [`/games/${game.slug}`, '/games', '/blog']) {
      const response = await send('POST', '/v1/admin/redirects', { fromPath, toPath: '/' });
      expect(response.statusCode, fromPath).toBe(409);
      expect(errorCode(response)).toBe('REDIRECT_FROM_LIVE_PAGE');
    }
    // A game that is not public may be redirected.
    await createRedirect({ fromPath: `/games/gone-${unique()}`, toPath: '/games' });

    const id = unique();
    await createRedirect({ fromPath: `/dup-${id}`, toPath: '/' });
    const second = await send('POST', '/v1/admin/redirects', {
      fromPath: `/dup-${id}`,
      toPath: '/games',
    });
    expect(second.statusCode).toBe(409);
    expect(errorCode(second)).toBe('ALREADY_EXISTS');
  });

  it('edits with the stale check (an automatic redirect becomes manual) and deletes', async () => {
    const game = await publishedGame();
    ok(await renameGame(game.id, `edited-${unique()}`));
    const automatic = await redirectFrom(`/games/${game.slug}`);
    expect(automatic?.isAutomatic).toBe(true);
    const id = automatic?.id ?? '';

    const stale = await send('PATCH', `/v1/admin/redirects/${id}`, {
      fromPath: `/games/${game.slug}`,
      toPath: '/games',
      statusCode: 302,
      updatedAt: '2020-01-01T00:00:00.000Z',
    });
    expect(stale.statusCode).toBe(409);
    expect(errorCode(stale)).toBe('STALE_UPDATE');

    const edited = RedirectBody.parse(
      ok(
        await send('PATCH', `/v1/admin/redirects/${id}`, {
          fromPath: `/games/${game.slug}`,
          toPath: '/games',
          statusCode: 302,
          updatedAt: automatic?.updatedAt.toISOString(),
        }),
      ).json(),
    ).data;
    expect(edited).toMatchObject({ toPath: '/games', statusCode: 302, source: 'manual' });
    expect(await resolve(`/games/${game.slug}`)).toEqual({ toPath: '/games', statusCode: 302 });

    ok(await send('DELETE', `/v1/admin/redirects/${id}`), 204);
    expect(await resolve(`/games/${game.slug}`)).toBeNull();
    expect((await send('DELETE', `/v1/admin/redirects/${id}`)).statusCode).toBe(404);
  });

  it('lists, searches and filters by source', async () => {
    const id = unique();
    await createRedirect({ fromPath: `/listed-${id}`, toPath: '/' });
    const found = RedirectList.parse(
      ok(await send('GET', `/v1/admin/redirects?q=listed-${id}`)).json(),
    );
    expect(found.data.map((item) => item.fromPath)).toEqual([`/listed-${id}`]);
    const automatic = RedirectList.parse(
      ok(await send('GET', `/v1/admin/redirects?q=listed-${id}&source=automatic`)).json(),
    );
    expect(automatic.meta.total).toBe(0);
  });

  it('needs redirects.manage', async () => {
    const seoOnly = await loginAsAdmin(database.client, { permissions: ['seo.manage'] });
    expect((await send('GET', '/v1/admin/redirects', undefined, seoOnly)).statusCode).toBe(403);
    expect(
      (await send('POST', '/v1/admin/redirects', { fromPath: '/a', toPath: '/b' }, seoOnly))
        .statusCode,
    ).toBe(403);
  });
});

describe('GET /v1/seo/redirects/resolve', () => {
  it('caches misses until a redirect change refreshes seo', async () => {
    const path = `/missing-${unique()}`;
    expect(await resolve(path)).toBeNull();
    // Written behind the API's back: the cached miss still answers.
    await database.client.urlRedirect.create({ data: { fromPath: path, toPath: '/' } });
    expect(await resolve(path)).toBeNull();
    // Any redirect change clears the lookups.
    await createRedirect({ fromPath: `/other-${unique()}`, toPath: '/' });
    expect(await resolve(path)).toEqual({ toPath: '/', statusCode: 301 });
  });

  it('counts each lookup that found a redirect, after answering', async () => {
    const created = await createRedirect({ fromPath: `/counted-${unique()}`, toPath: '/' });
    await resolve(created.fromPath);
    await resolve(created.fromPath.toUpperCase());
    await vi.waitFor(async () => {
      const row = await database.client.urlRedirect.findUniqueOrThrow({
        where: { id: created.id },
      });
      expect(row.hitCount).toBe(2n);
      expect(row.lastHitAt).not.toBeNull();
    });
  });

  it('refuses a path that is not one', async () => {
    const response = await testApp.app.inject({
      method: 'GET',
      url: '/v1/seo/redirects/resolve?path=https%3A%2F%2Fevil.example',
    });
    expect(response.statusCode).toBe(400);
  });
});
