/**
 * P2-BE-03: the category routes against a real database. Every test makes its own categories with unique
 * names, so the tests do not depend on each other.
 */
import { randomBytes } from 'node:crypto';

import {
  AdminCategorySchema,
  AdminCategoryTreeSchema,
  dataOf,
  ErrorBodySchema,
  SUPER_ADMIN_ROLE_KEY,
  type AdminCategory,
} from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();

const CategoryBody = dataOf(AdminCategorySchema);

function unique(): string {
  return randomBytes(4).toString('hex');
}

function send(
  testApp: TestApp,
  actor: SignedInAdmin,
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  url: string,
  payload?: object,
) {
  return testApp.app.inject({
    method,
    url,
    cookies: actor.cookies,
    ...(method === 'GET' ? {} : { headers: actor.writeHeaders }),
    ...(payload === undefined ? {} : { payload }),
  });
}

function errorCode(response: { json: () => unknown }): string {
  return ErrorBodySchema.parse(response.json()).error.code;
}

async function setUp(): Promise<{ testApp: TestApp; actor: SignedInAdmin }> {
  const testApp = await buildTestApp({ database: database.client, redis });
  const actor = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
  return { testApp, actor };
}

async function createCategory(
  testApp: TestApp,
  actor: SignedInAdmin,
  fields: { name?: string; parentId?: string | null; slug?: string } = {},
): Promise<AdminCategory> {
  const response = await send(testApp, actor, 'POST', '/v1/admin/categories', {
    name: fields.name ?? `Category ${unique()}`,
    ...(fields.parentId === undefined ? {} : { parentId: fields.parentId }),
    ...(fields.slug === undefined ? {} : { slug: fields.slug }),
  });
  expect(response.statusCode, response.body).toBe(201);
  return CategoryBody.parse(response.json()).data;
}

async function tree(testApp: TestApp, actor: SignedInAdmin): Promise<AdminCategory[]> {
  const response = await send(testApp, actor, 'GET', '/v1/admin/categories');
  expect(response.statusCode).toBe(200);
  return AdminCategoryTreeSchema.parse(response.json()).data;
}

/** A game in the given categories, published or a draft. */
async function createGame(
  categoryIds: readonly string[],
  {
    published = false,
    primaryCategoryId,
  }: { published?: boolean; primaryCategoryId?: string } = {},
) {
  const game = await database.client.game.create({
    data: {
      gameKey: `g${unique()}`,
      slug: `game-${unique()}`,
      title: 'Test game',
      integrationMethod: 'EXTERNAL_URL',
      externalUrl: 'https://example.com/game',
      ...(published ? { status: 'PUBLISHED', publishedAt: new Date() } : {}),
      ...(primaryCategoryId === undefined ? {} : { primaryCategoryId }),
      categories: { create: categoryIds.map((categoryId) => ({ categoryId })) },
    },
  });
  return game;
}

async function categoryIdsOf(gameId: string): Promise<string[]> {
  const links = await database.client.gameCategory.findMany({ where: { gameId } });
  return links.map((link) => link.categoryId).sort();
}

describe('create, read and change', () => {
  it('creates a category with a slug from its name, returns it in the tree, and audits it', async () => {
    const { testApp, actor } = await setUp();
    const name = `Racing ${unique()}`;
    const created = await createCategory(testApp, actor, { name });
    expect(created).toMatchObject({
      name,
      slug: name.toLowerCase().replace(' ', '-'),
      parentId: null,
      depth: 1,
      gamesCount: 0,
      allGamesCount: 0,
      isVisible: true,
    });

    const one = await send(testApp, actor, 'GET', `/v1/admin/categories/${created.id}`);
    expect(CategoryBody.parse(one.json()).data.id).toBe(created.id);
    expect((await tree(testApp, actor)).map((category) => category.id)).toContain(created.id);
    expect(
      await database.client.auditLog.count({
        where: { action: 'categories.created', entityId: created.id },
      }),
    ).toBe(1);
    await testApp.close();
  });

  it('lists children right after their parent, with their depth', async () => {
    const { testApp, actor } = await setUp();
    const parent = await createCategory(testApp, actor);
    const child = await createCategory(testApp, actor, { parentId: parent.id });
    const grandchild = await createCategory(testApp, actor, { parentId: child.id });

    const ids = (await tree(testApp, actor)).map((category) => category.id);
    const at = ids.indexOf(parent.id);
    expect(ids.slice(at, at + 3)).toEqual([parent.id, child.id, grandchild.id]);
    expect(grandchild.depth).toBe(3);
    await testApp.close();
  });

  it('refuses a slug another category uses with 409 SLUG_TAKEN', async () => {
    const { testApp, actor } = await setUp();
    const slug = `same-${unique()}`;
    await createCategory(testApp, actor, { slug });
    const again = await send(testApp, actor, 'POST', '/v1/admin/categories', {
      name: 'Other',
      slug,
    });
    expect(again.statusCode).toBe(409);
    expect(errorCode(again)).toBe('SLUG_TAKEN');
    await testApp.close();
  });

  it('changes a category, audits before and after, and refuses a stale form with 409', async () => {
    const { testApp, actor } = await setUp();
    const category = await createCategory(testApp, actor);
    const changed = await send(testApp, actor, 'PATCH', `/v1/admin/categories/${category.id}`, {
      name: 'Renamed',
      isFeatured: true,
      colorHue: 200,
      updatedAt: category.updatedAt,
    });
    expect(changed.statusCode, changed.body).toBe(200);
    expect(CategoryBody.parse(changed.json()).data).toMatchObject({
      name: 'Renamed',
      slug: category.slug,
      isFeatured: true,
      colorHue: 200,
    });

    const stale = await send(testApp, actor, 'PATCH', `/v1/admin/categories/${category.id}`, {
      name: 'Too late',
      updatedAt: category.updatedAt,
    });
    expect(stale.statusCode).toBe(409);
    expect(errorCode(stale)).toBe('STALE_UPDATE');

    const entry = await database.client.auditLog.findFirstOrThrow({
      where: { action: 'categories.updated', entityId: category.id },
    });
    expect(entry.details).toMatchObject({
      before: { name: category.name, isFeatured: false },
      after: { name: 'Renamed', isFeatured: true },
    });
    await testApp.close();
  });

  it('sanitises the description on create and on change', async () => {
    const { testApp, actor } = await setUp();
    const created = await send(testApp, actor, 'POST', '/v1/admin/categories', {
      name: `Category ${unique()}`,
      descriptionHtml:
        '<p onclick="alert(1)">Fast <strong>games</strong></p><script>alert(1)</script>' +
        '<a href="javascript:alert(1)">bad</a> <a href="https://example.com/">good</a>',
    });
    expect(created.statusCode, created.body).toBe(201);
    const category = CategoryBody.parse(created.json()).data;
    expect(category.descriptionHtml).toBe(
      '<p>Fast <strong>games</strong></p><a>bad</a> ' +
        '<a href="https://example.com/" rel="noopener nofollow">good</a>',
    );

    const changed = await send(testApp, actor, 'PATCH', `/v1/admin/categories/${category.id}`, {
      descriptionHtml: '<iframe src="https://evil.example"></iframe><h2 style="color:red">New</h2>',
      updatedAt: category.updatedAt,
    });
    expect(changed.statusCode, changed.body).toBe(200);
    const stored = await database.client.category.findUniqueOrThrow({
      where: { id: category.id },
    });
    expect(stored.descriptionHtml).toBe('<h2>New</h2>');
    await testApp.close();
  });

  it('refuses an icon that is not in the media library', async () => {
    const { testApp, actor } = await setUp();
    const response = await send(testApp, actor, 'POST', '/v1/admin/categories', {
      name: `Icon ${unique()}`,
      iconMediaId: '0190a5e4-0000-7000-8000-000000000000',
    });
    expect(response.statusCode).toBe(400);
    expect(errorCode(response)).toBe('VALIDATION_ERROR');
    await testApp.close();
  });

  it('shows the icon and banner as media summaries with their URLs, and null without them', async () => {
    const { testApp, actor } = await setUp();
    const prefix = `media/${unique()}/`;
    const icon = await database.client.mediaAsset.create({
      data: {
        kind: 'IMAGE',
        status: 'READY',
        storagePrefix: prefix,
        originalFileName: 'icon.png',
        mimeType: 'image/png',
        sizeBytes: 100n,
        checksumSha256: '0'.repeat(64),
        width: 512,
        height: 512,
        altText: 'A red car',
        variants: [
          { format: 'webp', width: 256, height: 256, sizeBytes: 10, key: `${prefix}256.webp` },
          { format: 'webp', width: 512, height: 512, sizeBytes: 20, key: `${prefix}512.webp` },
        ],
      },
    });
    const created = await send(testApp, actor, 'POST', '/v1/admin/categories', {
      name: `Icon ${unique()}`,
      iconMediaId: icon.id,
    });
    expect(created.statusCode, created.body).toBe(201);
    const category = CategoryBody.parse(created.json()).data;
    const expected = {
      id: icon.id,
      kind: 'IMAGE',
      status: 'READY',
      url: `https://assets.zappyo.test/${prefix}512.webp`,
      width: 512,
      height: 512,
      altText: 'A red car',
    };
    expect(category.icon).toEqual(expected);
    expect(category.banner).toBeNull();

    const read = await send(testApp, actor, 'GET', `/v1/admin/categories/${category.id}`);
    expect(CategoryBody.parse(read.json()).data.icon).toEqual(expected);
    expect((await tree(testApp, actor)).find((item) => item.id === category.id)?.icon).toEqual(
      expected,
    );

    const changed = await send(testApp, actor, 'PATCH', `/v1/admin/categories/${category.id}`, {
      iconMediaId: null,
      bannerMediaId: icon.id,
      updatedAt: category.updatedAt,
    });
    expect(changed.statusCode, changed.body).toBe(200);
    const saved = CategoryBody.parse(changed.json()).data;
    expect(saved.icon).toBeNull();
    expect(saved.banner).toEqual(expected);
    await testApp.close();
  });

  it('answers 404 for a category that does not exist', async () => {
    const { testApp, actor } = await setUp();
    const response = await send(
      testApp,
      actor,
      'GET',
      '/v1/admin/categories/0190a5e4-0000-7000-8000-000000000000',
    );
    expect(response.statusCode).toBe(404);
    await testApp.close();
  });
});

describe('the tree rules', () => {
  it('refuses a fourth level with 422 CATEGORY_TOO_DEEP', async () => {
    const { testApp, actor } = await setUp();
    const first = await createCategory(testApp, actor);
    const second = await createCategory(testApp, actor, { parentId: first.id });
    const third = await createCategory(testApp, actor, { parentId: second.id });

    const fourth = await send(testApp, actor, 'POST', '/v1/admin/categories', {
      name: `Fourth ${unique()}`,
      parentId: third.id,
    });
    expect(fourth.statusCode).toBe(422);
    expect(errorCode(fourth)).toBe('CATEGORY_TOO_DEEP');

    // Moving a two-level branch under the second level would make four levels too.
    const branch = await createCategory(testApp, actor);
    await createCategory(testApp, actor, { parentId: branch.id });
    const move = await send(testApp, actor, 'PATCH', `/v1/admin/categories/${branch.id}`, {
      parentId: second.id,
      updatedAt: branch.updatedAt,
    });
    expect(move.statusCode).toBe(422);
    expect(errorCode(move)).toBe('CATEGORY_TOO_DEEP');
    await testApp.close();
  });

  it('refuses moving a category under its own child with 422 CATEGORY_CYCLE', async () => {
    const { testApp, actor } = await setUp();
    const parent = await createCategory(testApp, actor);
    const child = await createCategory(testApp, actor, { parentId: parent.id });
    const response = await send(testApp, actor, 'PATCH', `/v1/admin/categories/${parent.id}`, {
      parentId: child.id,
      updatedAt: parent.updatedAt,
    });
    expect(response.statusCode).toBe(422);
    expect(errorCode(response)).toBe('CATEGORY_CYCLE');
    await testApp.close();
  });

  it('moves a category under another parent', async () => {
    const { testApp, actor } = await setUp();
    const parent = await createCategory(testApp, actor);
    const category = await createCategory(testApp, actor);
    const response = await send(testApp, actor, 'PATCH', `/v1/admin/categories/${category.id}`, {
      parentId: parent.id,
      updatedAt: category.updatedAt,
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(CategoryBody.parse(response.json()).data).toMatchObject({
      parentId: parent.id,
      depth: 2,
    });
    await testApp.close();
  });
});

describe('reorder', () => {
  it('puts the children of one parent in the new order', async () => {
    const { testApp, actor } = await setUp();
    const parent = await createCategory(testApp, actor);
    const a = await createCategory(testApp, actor, { name: `A ${unique()}`, parentId: parent.id });
    const b = await createCategory(testApp, actor, { name: `B ${unique()}`, parentId: parent.id });
    const c = await createCategory(testApp, actor, { name: `C ${unique()}`, parentId: parent.id });

    const response = await send(testApp, actor, 'PUT', '/v1/admin/categories/order', {
      parentId: parent.id,
      orderedIds: [c.id, a.id, b.id],
    });
    expect(response.statusCode, response.body).toBe(200);
    const children = AdminCategoryTreeSchema.parse(response.json()).data.filter(
      (category) => category.parentId === parent.id,
    );
    expect(children.map((category) => category.id)).toEqual([c.id, a.id, b.id]);
    expect(
      await database.client.auditLog.count({
        where: { action: 'categories.reordered', entityId: parent.id },
      }),
    ).toBe(1);
    await testApp.close();
  });

  it('refuses a list that leaves out a child', async () => {
    const { testApp, actor } = await setUp();
    const parent = await createCategory(testApp, actor);
    const a = await createCategory(testApp, actor, { parentId: parent.id });
    await createCategory(testApp, actor, { parentId: parent.id });
    const response = await send(testApp, actor, 'PUT', '/v1/admin/categories/order', {
      parentId: parent.id,
      orderedIds: [a.id],
    });
    expect(response.statusCode).toBe(400);
    expect(errorCode(response)).toBe('VALIDATION_ERROR');
    await testApp.close();
  });
});

describe('merge', () => {
  it('moves every game to the target, keeps primary categories right, and removes the source', async () => {
    const { testApp, actor } = await setUp();
    const source = await createCategory(testApp, actor);
    const target = await createCategory(testApp, actor);
    const onlySource = await createGame([source.id], {
      published: true,
      primaryCategoryId: source.id,
    });
    const both = await createGame([source.id, target.id], { published: true });
    const draft = await createGame([source.id]);

    const response = await send(testApp, actor, 'POST', `/v1/admin/categories/${source.id}/merge`, {
      targetCategoryId: target.id,
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(CategoryBody.parse(response.json()).data).toMatchObject({
      id: target.id,
      gamesCount: 2,
      allGamesCount: 3,
    });

    expect(await categoryIdsOf(onlySource.id)).toEqual([target.id]);
    expect(await categoryIdsOf(both.id)).toEqual([target.id]);
    expect(await categoryIdsOf(draft.id)).toEqual([target.id]);
    const moved = await database.client.game.findUniqueOrThrow({ where: { id: onlySource.id } });
    expect(moved.primaryCategoryId).toBe(target.id);

    const gone = await send(testApp, actor, 'GET', `/v1/admin/categories/${source.id}`);
    expect(gone.statusCode).toBe(404);
    expect(
      await database.client.auditLog.count({
        where: { action: 'categories.merged', entityId: source.id },
      }),
    ).toBe(1);
    await testApp.close();
  });

  it('refuses to merge a category into itself, or one that has children', async () => {
    const { testApp, actor } = await setUp();
    const parent = await createCategory(testApp, actor);
    await createCategory(testApp, actor, { parentId: parent.id });
    const target = await createCategory(testApp, actor);

    const self = await send(testApp, actor, 'POST', `/v1/admin/categories/${target.id}/merge`, {
      targetCategoryId: target.id,
    });
    expect(self.statusCode).toBe(400);

    const withChildren = await send(
      testApp,
      actor,
      'POST',
      `/v1/admin/categories/${parent.id}/merge`,
      { targetCategoryId: target.id },
    );
    expect(withChildren.statusCode).toBe(422);
    expect(errorCode(withChildren)).toBe('CATEGORY_HAS_CHILDREN');
    await testApp.close();
  });
});

describe('delete', () => {
  it('deletes an empty category, frees its slug and audits it', async () => {
    const { testApp, actor } = await setUp();
    const slug = `empty-${unique()}`;
    const category = await createCategory(testApp, actor, { slug });
    const response = await send(testApp, actor, 'DELETE', `/v1/admin/categories/${category.id}`);
    expect(response.statusCode).toBe(204);
    expect((await tree(testApp, actor)).map((entry) => entry.id)).not.toContain(category.id);
    await createCategory(testApp, actor, { slug });
    expect(
      await database.client.auditLog.count({
        where: { action: 'categories.deleted', entityId: category.id },
      }),
    ).toBe(1);
    await testApp.close();
  });

  it('refuses a category with games and no target with 422 CATEGORY_HAS_GAMES', async () => {
    const { testApp, actor } = await setUp();
    const category = await createCategory(testApp, actor);
    await createGame([category.id]);
    const response = await send(testApp, actor, 'DELETE', `/v1/admin/categories/${category.id}`);
    expect(response.statusCode).toBe(422);
    const body = ErrorBodySchema.parse(response.json());
    expect(body.error.code).toBe('CATEGORY_HAS_GAMES');
    expect(body.error.details).toEqual({ gamesCount: 1 });
    await testApp.close();
  });

  it('moves the games to the target when one is given', async () => {
    const { testApp, actor } = await setUp();
    const category = await createCategory(testApp, actor);
    const target = await createCategory(testApp, actor);
    const game = await createGame([category.id], { published: true });
    const response = await send(
      testApp,
      actor,
      'DELETE',
      `/v1/admin/categories/${category.id}?targetCategoryId=${target.id}`,
    );
    expect(response.statusCode, response.body).toBe(204);
    expect(await categoryIdsOf(game.id)).toEqual([target.id]);
    const after = await send(testApp, actor, 'GET', `/v1/admin/categories/${target.id}`);
    expect(CategoryBody.parse(after.json()).data.gamesCount).toBe(1);
    await testApp.close();
  });

  it('refuses a category that has children with 422 CATEGORY_HAS_CHILDREN', async () => {
    const { testApp, actor } = await setUp();
    const parent = await createCategory(testApp, actor);
    await createCategory(testApp, actor, { parentId: parent.id });
    const response = await send(testApp, actor, 'DELETE', `/v1/admin/categories/${parent.id}`);
    expect(response.statusCode).toBe(422);
    expect(errorCode(response)).toBe('CATEGORY_HAS_CHILDREN');
    await testApp.close();
  });
});

describe('permissions', () => {
  it('refuses every route to an admin without categories.manage or games.view', async () => {
    const { testApp, actor } = await setUp();
    const category = await createCategory(testApp, actor);
    const viewer = await loginAsAdmin(database.client, { permissions: ['dashboard.view'] });

    const attempts = [
      send(testApp, viewer, 'GET', '/v1/admin/categories'),
      send(testApp, viewer, 'POST', '/v1/admin/categories', { name: 'Nope' }),
      send(testApp, viewer, 'GET', `/v1/admin/categories/${category.id}`),
      send(testApp, viewer, 'PATCH', `/v1/admin/categories/${category.id}`, {
        name: 'Nope',
        updatedAt: category.updatedAt,
      }),
      send(testApp, viewer, 'PUT', '/v1/admin/categories/order', {
        parentId: null,
        orderedIds: [category.id],
      }),
      send(testApp, viewer, 'POST', `/v1/admin/categories/${category.id}/merge`, {
        targetCategoryId: category.id,
      }),
      send(testApp, viewer, 'DELETE', `/v1/admin/categories/${category.id}`),
    ];
    for (const response of await Promise.all(attempts)) {
      expect(response.statusCode).toBe(403);
    }
    expect((await tree(testApp, actor)).map((entry) => entry.id)).toContain(category.id);
    await testApp.close();
  });
  it('lets an admin with games.view read the tree, and nothing more', async () => {
    const { testApp, actor } = await setUp();
    const category = await createCategory(testApp, actor);
    const gamesViewer = await loginAsAdmin(database.client, {
      permissions: ['dashboard.view', 'games.view'],
    });
    const read = await send(testApp, gamesViewer, 'GET', '/v1/admin/categories');
    expect(read.statusCode).toBe(200);
    expect(AdminCategoryTreeSchema.parse(read.json()).data.map((entry) => entry.id)).toContain(
      category.id,
    );
    const attempts = [
      send(testApp, gamesViewer, 'GET', `/v1/admin/categories/${category.id}`),
      send(testApp, gamesViewer, 'POST', '/v1/admin/categories', { name: 'Nope' }),
      send(testApp, gamesViewer, 'DELETE', `/v1/admin/categories/${category.id}`),
    ];
    for (const response of await Promise.all(attempts)) {
      expect(response.statusCode).toBe(403);
    }
    await testApp.close();
  });

  it('lets an admin with categories.manage but not games.view read the tree', async () => {
    const { testApp } = await setUp();
    const manager = await loginAsAdmin(database.client, {
      permissions: ['dashboard.view', 'categories.manage'],
    });
    const read = await send(testApp, manager, 'GET', '/v1/admin/categories');
    expect(read.statusCode).toBe(200);
    await testApp.close();
  });
});
