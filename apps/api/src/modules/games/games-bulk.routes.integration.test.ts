/**
 * P2-BE-24: bulk game actions and the manual order against a real database and Redis. Bulk: a result per
 * game in request order, a refused game is left exactly as it was (also when it fails half-way), and each
 * action needs its own permission. Order: listed games first, every other game after them (new and copied
 * games too), nothing saved when an id is wrong. Every test makes its own games and catalogue entries.
 */
import { randomBytes } from 'node:crypto';

import {
  BulkGamesResultSchema,
  ErrorBodySchema,
  PublishCheckSchema,
  SUPER_ADMIN_ROLE_KEY,
  type BulkGamesBody,
  type GameStatus,
  type PermissionKey,
} from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');
const UNKNOWN_ID = '0190f0f0-0000-7000-8000-00000000000b';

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

function bulk(body: BulkGamesBody | Record<string, unknown>, actor = admin) {
  return testApp.app.inject({
    method: 'POST',
    url: '/v1/admin/games/bulk',
    cookies: actor.cookies,
    headers: actor.writeHeaders,
    payload: body,
  });
}

async function bulkResults(body: BulkGamesBody, actor = admin) {
  const response = await bulk(body, actor);
  expect(response.statusCode, response.body).toBe(200);
  return BulkGamesResultSchema.parse(response.json()).data;
}

function order(orderedGameIds: readonly string[], actor = admin) {
  return testApp.app.inject({
    method: 'PUT',
    url: '/v1/admin/games/order',
    cookies: actor.cookies,
    headers: actor.writeHeaders,
    payload: { orderedGameIds },
  });
}

function errorOf(response: { json: () => unknown }) {
  return ErrorBodySchema.parse(response.json()).error;
}

async function signIn(permissions: readonly PermissionKey[]) {
  return loginAsAdmin(database.client, { permissions });
}

async function createCategory(name = 'Racing') {
  return database.client.category.create({ data: { slug: `category-${unique()}`, name } });
}

async function createAsset() {
  return database.client.mediaAsset.create({
    data: {
      kind: 'IMAGE',
      status: 'READY',
      storagePrefix: `media/${unique()}/`,
      originalFileName: 'image.png',
      mimeType: 'image/png',
      sizeBytes: 100n,
      checksumSha256: '0'.repeat(64),
    },
  });
}

/** A draft that misses every publish requirement but its title and slug. */
async function createBareGame(status: GameStatus = 'DRAFT') {
  return database.client.game.create({
    data: {
      gameKey: `g${unique()}`,
      slug: `game-${unique()}`,
      title: 'Bare Game',
      integrationMethod: 'ZIP_UPLOAD',
      status,
    },
  });
}

/** A game that meets every publish requirement, in a category of its own. */
async function createReadyGame(status: GameStatus = 'DRAFT') {
  const category = await createCategory();
  const game = await database.client.game.create({
    data: {
      gameKey: `g${unique()}`,
      slug: `game-${unique()}`,
      title: 'Car Racing',
      integrationMethod: 'ZIP_UPLOAD',
      shortDescription: 'Race cars.',
      longDescriptionHtml: '<p>Race cars around the track.</p>',
      primaryCategoryId: category.id,
      licenseInfo: 'Licensed from the developer.',
      isLicenseConfirmed: true,
      supportedDevices: ['DESKTOP', 'PHONE'],
    },
  });
  await database.client.gameCategory.create({ data: { gameId: game.id, categoryId: category.id } });
  for (const role of ['ICON', 'THUMBNAIL'] as const) {
    const asset = await createAsset();
    await database.client.gameMedia.create({
      data: { gameId: game.id, mediaAssetId: asset.id, role },
    });
  }
  const build = await database.client.gameBuild.create({
    data: {
      gameId: game.id,
      versionNumber: 1,
      status: 'READY',
      storagePrefix: 'games/unused/',
      entryPoint: 'index.html',
      detectedGameType: 'HTML5',
      uploadedByAdminId: admin.adminUserId,
    },
  });
  // A published game must have a live build (database check), so the status comes with it.
  await database.client.game.update({
    where: { id: game.id },
    data: {
      activeBuildId: build.id,
      status,
      ...(status === 'PUBLISHED' ? { publishedAt: new Date() } : {}),
    },
  });
  await database.client.gameRuntimeConfig.create({ data: { gameId: game.id } });
  if (status === 'PUBLISHED') {
    await database.client.category.update({
      where: { id: category.id },
      data: { gamesCount: 1 },
    });
  }
  return { game, category };
}

async function gameRow(gameId: string) {
  return database.client.game.findUniqueOrThrow({
    where: { id: gameId },
    include: { categories: { select: { categoryId: true } } },
  });
}

async function categoryIdsOf(gameId: string): Promise<string[]> {
  return (await gameRow(gameId)).categories.map((link) => link.categoryId).sort();
}

async function gamesCountOf(categoryId: string): Promise<number> {
  const category = await database.client.category.findUniqueOrThrow({ where: { id: categoryId } });
  return Number(category.gamesCount);
}

async function auditsOf(entityId: string, action?: string) {
  return database.client.auditLog.findMany({
    where: { entityId, ...(action === undefined ? {} : { action }) },
    orderBy: { createdAt: 'asc' },
  });
}

describe('POST /v1/admin/games/bulk', () => {
  it('publishes the ready games and reports why each other game was refused, in request order', async () => {
    const ready = await createReadyGame();
    const bare = await createBareGame();
    const published = await createReadyGame('PUBLISHED');
    const binned = await createReadyGame();
    await database.client.game.update({
      where: { id: binned.game.id },
      data: { deletedAt: new Date() },
    });
    const bareBefore = await gameRow(bare.id);

    const results = await bulkResults({
      action: 'PUBLISH',
      gameIds: [bare.id, ready.game.id, published.game.id, UNKNOWN_ID, binned.game.id],
    });

    expect(results.map((result) => [result.gameId, result.isSuccess, result.error?.code])).toEqual([
      [bare.id, false, 'GAME_NOT_READY'],
      [ready.game.id, true, undefined],
      [published.game.id, false, 'INVALID_STATE_TRANSITION'],
      [UNKNOWN_ID, false, 'NOT_FOUND'],
      [binned.game.id, false, 'NOT_FOUND'],
    ]);
    expect(results[1]?.error).toBeNull();
    // The refused game gets the same details as the one-game route: what is missing.
    const notReady = PublishCheckSchema.parse(results[0]?.error?.details);
    expect(notReady.isReady).toBe(false);
    expect(notReady.missing).toEqual(expect.arrayContaining(['primaryCategory', 'icon']));
    expect(results[0]?.error?.message).toBe('This game is not ready to publish.');

    expect((await gameRow(ready.game.id)).status).toBe('PUBLISHED');
    expect(await gamesCountOf(ready.category.id)).toBe(1);
    expect(await auditsOf(ready.game.id, 'games.published')).toHaveLength(1);
    // Nothing was written for a refused game.
    expect(await gameRow(bare.id)).toEqual(bareBefore);
    expect(await auditsOf(bare.id)).toHaveLength(0);
    expect(await auditsOf(published.game.id)).toHaveLength(0);
  });

  it('hides and archives each game on its own', async () => {
    const published = await createReadyGame('PUBLISHED');
    const draft = await createBareGame();

    const hidden = await bulkResults({
      action: 'UNPUBLISH',
      gameIds: [published.game.id, draft.id],
    });
    expect(hidden.map((result) => result.error?.code ?? 'OK')).toEqual([
      'OK',
      'INVALID_STATE_TRANSITION',
    ]);
    expect((await gameRow(published.game.id)).status).toBe('HIDDEN');
    expect((await gameRow(draft.id)).status).toBe('DRAFT');
    expect(await gamesCountOf(published.category.id)).toBe(0);

    const archived = await bulkResults({
      action: 'ARCHIVE',
      gameIds: [published.game.id, draft.id],
    });
    expect(archived.every((result) => result.isSuccess)).toBe(true);
    expect((await gameRow(published.game.id)).status).toBe('ARCHIVED');
    expect((await gameRow(draft.id)).status).toBe('ARCHIVED');
    expect(await auditsOf(draft.id, 'games.archived')).toHaveLength(1);
  });

  it('moves games to the bin and recounts the catalogue', async () => {
    const published = await createReadyGame('PUBLISHED');
    const draft = await createBareGame();
    await database.client.game.update({ where: { id: draft.id }, data: { deletedAt: new Date() } });

    const results = await bulkResults({
      action: 'DELETE',
      gameIds: [published.game.id, draft.id],
    });

    expect(results.map((result) => result.error?.code ?? 'OK')).toEqual(['OK', 'NOT_FOUND']);
    expect((await gameRow(published.game.id)).deletedAt).not.toBeNull();
    expect(await gamesCountOf(published.category.id)).toBe(0);
    expect(await auditsOf(published.game.id, 'games.deleted')).toHaveLength(1);
  });

  describe('SET_CATEGORY', () => {
    it('adds the category and makes it primary, keeping the other categories', async () => {
      const target = await createCategory('Puzzle');
      const game = await createReadyGame();
      const before = await gameRow(game.game.id);

      const results = await bulkResults({
        action: 'SET_CATEGORY',
        gameIds: [game.game.id],
        categoryId: target.id,
      });

      expect(results).toEqual([{ gameId: game.game.id, isSuccess: true, error: null }]);
      const after = await gameRow(game.game.id);
      expect(after.primaryCategoryId).toBe(target.id);
      expect(await categoryIdsOf(game.game.id)).toEqual([game.category.id, target.id].sort());
      expect(after.updatedAt.getTime()).toBeGreaterThanOrEqual(before.updatedAt.getTime());
      const [audit] = await auditsOf(game.game.id, 'games.updated');
      expect(audit?.details).toMatchObject({
        before: { primaryCategoryId: game.category.id },
        after: { primaryCategoryId: target.id },
      });
      // A draft does not count in the catalogue.
      expect(await gamesCountOf(target.id)).toBe(0);
    });

    it('counts a published game in its new category', async () => {
      const target = await createCategory('Puzzle');
      const game = await createReadyGame('PUBLISHED');

      await bulkResults({ action: 'SET_CATEGORY', gameIds: [game.game.id], categoryId: target.id });

      expect(await gamesCountOf(target.id)).toBe(1);
      expect(await gamesCountOf(game.category.id)).toBe(1);
    });

    it('makes a category the game already has primary without adding it twice', async () => {
      const game = await createReadyGame();
      const second = await createCategory('Puzzle');
      await database.client.gameCategory.create({
        data: { gameId: game.game.id, categoryId: second.id },
      });

      await bulkResults({ action: 'SET_CATEGORY', gameIds: [game.game.id], categoryId: second.id });

      expect((await gameRow(game.game.id)).primaryCategoryId).toBe(second.id);
      expect(await categoryIdsOf(game.game.id)).toEqual([game.category.id, second.id].sort());
    });

    it('changes nothing for a game whose primary category it already is', async () => {
      const game = await createReadyGame();
      const before = await gameRow(game.game.id);

      const results = await bulkResults({
        action: 'SET_CATEGORY',
        gameIds: [game.game.id],
        categoryId: game.category.id,
      });

      expect(results[0]?.isSuccess).toBe(true);
      expect(await gameRow(game.game.id)).toEqual(before);
      expect(await auditsOf(game.game.id)).toHaveLength(0);
    });

    it('refuses a game that already has ten categories and leaves it as it was', async () => {
      const full = await createReadyGame();
      for (let index = 0; index < 9; index += 1) {
        const extra = await createCategory(`Extra ${index}`);
        await database.client.gameCategory.create({
          data: { gameId: full.game.id, categoryId: extra.id },
        });
      }
      const other = await createReadyGame();
      const target = await createCategory('Puzzle');
      const before = await gameRow(full.game.id);

      const results = await bulkResults({
        action: 'SET_CATEGORY',
        gameIds: [full.game.id, other.game.id],
        categoryId: target.id,
      });

      expect(results[0]).toMatchObject({
        isSuccess: false,
        error: { code: 'BUSINESS_RULE_FAILED', details: { maxCategories: 10 } },
      });
      expect(results[1]?.isSuccess).toBe(true);
      expect(await gameRow(full.game.id)).toEqual(before);
      expect(await auditsOf(full.game.id)).toHaveLength(0);
    });

    it('can make one of ten categories primary', async () => {
      const full = await createReadyGame();
      const extras = [];
      for (let index = 0; index < 9; index += 1) {
        const extra = await createCategory(`Extra ${index}`);
        extras.push(extra);
        await database.client.gameCategory.create({
          data: { gameId: full.game.id, categoryId: extra.id },
        });
      }
      const last = extras[8];
      if (last === undefined) {
        throw new Error('The fixture made nine extra categories.');
      }

      const results = await bulkResults({
        action: 'SET_CATEGORY',
        gameIds: [full.game.id],
        categoryId: last.id,
      });

      expect(results[0]?.isSuccess).toBe(true);
      expect((await gameRow(full.game.id)).primaryCategoryId).toBe(last.id);
    });

    it('refuses the whole request when the category does not exist or is deleted', async () => {
      const game = await createReadyGame();
      const deleted = await createCategory('Old');
      await database.client.category.update({
        where: { id: deleted.id },
        data: { deletedAt: new Date() },
      });
      const before = await gameRow(game.game.id);

      for (const categoryId of [UNKNOWN_ID, deleted.id]) {
        const response = await bulk({
          action: 'SET_CATEGORY',
          gameIds: [game.game.id],
          categoryId,
        });
        expect(response.statusCode, response.body).toBe(400);
        expect(errorOf(response)).toMatchObject({
          code: 'VALIDATION_ERROR',
          details: { categoryId },
        });
      }
      expect(await gameRow(game.game.id)).toEqual(before);
    });
  });

  it('writes nothing for a game that fails half-way and goes on with the others', async () => {
    const target = await createCategory('Puzzle');
    const failing = await createReadyGame('PUBLISHED');
    const fine = await createReadyGame();
    const before = await gameRow(failing.game.id);
    // The audit row is the last write of the game's transaction: refusing it fails the game after its
    // category and primary category were already written in that transaction.
    const trigger = `refuse_audit_${unique()}`;
    await database.client.$executeRawUnsafe(`
      CREATE FUNCTION ${trigger}() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.entity_id::text = '${failing.game.id}' THEN
          RAISE EXCEPTION 'audit refused for the test';
        END IF;
        RETURN NEW;
      END $$`);
    await database.client.$executeRawUnsafe(
      `CREATE TRIGGER ${trigger} BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION ${trigger}()`,
    );
    try {
      const results = await bulkResults({
        action: 'SET_CATEGORY',
        gameIds: [failing.game.id, fine.game.id],
        categoryId: target.id,
      });

      expect(results[0]).toEqual({
        gameId: failing.game.id,
        isSuccess: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Something went wrong with this game. Try it again on its own.',
        },
      });
      expect(results[1]?.isSuccess).toBe(true);
    } finally {
      await database.client.$executeRawUnsafe(`DROP TRIGGER ${trigger} ON audit_logs`);
      await database.client.$executeRawUnsafe(`DROP FUNCTION ${trigger}()`);
    }
    expect(await gameRow(failing.game.id)).toEqual(before);
    expect(await gamesCountOf(target.id)).toBe(0);
    expect((await gameRow(fine.game.id)).primaryCategoryId).toBe(target.id);
    expect(
      testApp.logLines.some(
        (line) => line.msg === 'bulk game action failed' && line.gameId === failing.game.id,
      ),
    ).toBe(true);
  });

  it('refuses the games after a category is deleted while the request runs', async () => {
    const target = await createCategory('Puzzle');
    const first = await createReadyGame();
    const second = await createReadyGame();
    const before = await gameRow(second.game.id);
    // Deletes the category in the same moment the first game is saved, as another admin could.
    const trigger = `delete_category_${unique()}`;
    await database.client.$executeRawUnsafe(`
      CREATE FUNCTION ${trigger}() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.entity_id::text = '${first.game.id}' THEN
          UPDATE categories SET deleted_at = now() WHERE id = '${target.id}';
        END IF;
        RETURN NEW;
      END $$`);
    await database.client.$executeRawUnsafe(
      `CREATE TRIGGER ${trigger} AFTER INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION ${trigger}()`,
    );
    try {
      const results = await bulkResults({
        action: 'SET_CATEGORY',
        gameIds: [first.game.id, second.game.id],
        categoryId: target.id,
      });

      expect(results.map((result) => result.error?.code ?? 'OK')).toEqual([
        'OK',
        'VALIDATION_ERROR',
      ]);
    } finally {
      await database.client.$executeRawUnsafe(`DROP TRIGGER ${trigger} ON audit_logs`);
      await database.client.$executeRawUnsafe(`DROP FUNCTION ${trigger}()`);
    }
    expect(await gameRow(second.game.id)).toEqual(before);
  });

  describe('permissions', () => {
    it('needs games.publish to publish, hide or archive', async () => {
      const editor = await signIn(['games.view', 'games.edit', 'games.delete']);
      const game = await createReadyGame();
      for (const action of ['PUBLISH', 'UNPUBLISH', 'ARCHIVE'] as const) {
        const response = await bulk({ action, gameIds: [game.game.id] }, editor);
        expect(response.statusCode, action).toBe(403);
        expect(errorOf(response).code).toBe('FORBIDDEN');
      }
      expect((await gameRow(game.game.id)).status).toBe('DRAFT');

      const publisher = await signIn(['games.publish']);
      expect(
        (await bulkResults({ action: 'PUBLISH', gameIds: [game.game.id] }, publisher))[0],
      ).toMatchObject({ isSuccess: true });
    });

    it('needs games.delete to delete', async () => {
      const publisher = await signIn(['games.view', 'games.edit', 'games.publish']);
      const game = await createBareGame();
      const response = await bulk({ action: 'DELETE', gameIds: [game.id] }, publisher);
      expect(response.statusCode).toBe(403);
      expect((await gameRow(game.id)).deletedAt).toBeNull();

      const deleter = await signIn(['games.delete']);
      expect(
        (await bulkResults({ action: 'DELETE', gameIds: [game.id] }, deleter))[0]?.isSuccess,
      ).toBe(true);
    });

    it('needs games.edit to set the category', async () => {
      const publisher = await signIn(['games.view', 'games.publish', 'games.delete']);
      const game = await createReadyGame();
      const target = await createCategory('Puzzle');
      const body: BulkGamesBody = {
        action: 'SET_CATEGORY',
        gameIds: [game.game.id],
        categoryId: target.id,
      };
      expect((await bulk(body, publisher)).statusCode).toBe(403);
      expect((await gameRow(game.game.id)).primaryCategoryId).toBe(game.category.id);

      const editor = await signIn(['games.edit']);
      expect((await bulkResults(body, editor))[0]?.isSuccess).toBe(true);
    });

    it('refuses an admin without a session', async () => {
      const response = await testApp.app.inject({
        method: 'POST',
        url: '/v1/admin/games/bulk',
        payload: { action: 'DELETE', gameIds: [UNKNOWN_ID] },
      });
      expect(response.statusCode).toBe(401);
    });
  });

  it('refuses an unknown action and more than 100 games', async () => {
    expect((await bulk({ action: 'FEATURE', gameIds: [UNKNOWN_ID] })).statusCode).toBe(400);
    const tooMany = Array.from(
      { length: 101 },
      (_, index) => `0190f0f0-0000-7000-8000-${String(index).padStart(12, '0')}`,
    );
    expect((await bulk({ action: 'DELETE', gameIds: tooMany })).statusCode).toBe(400);
  });
});

describe('PUT /v1/admin/games/order', () => {
  async function sortOrders(): Promise<Map<string, number>> {
    const rows = await database.client.game.findMany({ select: { id: true, sortOrder: true } });
    return new Map(rows.map((row) => [row.id, row.sortOrder]));
  }

  it('puts the listed games first, in list order, and every other game after them', async () => {
    const [first, second, third, other] = await Promise.all([
      createBareGame(),
      createBareGame('HIDDEN'),
      createBareGame(),
      createBareGame(),
    ]);
    const binned = await createBareGame();
    await database.client.game.update({
      where: { id: binned.id },
      data: { deletedAt: new Date(), sortOrder: 0 },
    });
    const updatedBefore = (await gameRow(first.id)).updatedAt;

    const response = await order([third.id, first.id, second.id]);
    expect(response.statusCode, response.body).toBe(204);

    const orders = await sortOrders();
    expect([orders.get(third.id), orders.get(first.id), orders.get(second.id)]).toEqual([0, 1, 2]);
    expect(orders.get(other.id)).toBe(3);
    expect(orders.get(binned.id)).toBe(3);
    for (const [id, sortOrder] of orders) {
      if (![third.id, first.id, second.id].includes(id)) {
        expect(sortOrder, id).toBe(3);
      }
    }
    // The order is not part of the edit form: an open form can still save.
    expect((await gameRow(first.id)).updatedAt).toEqual(updatedBefore);

    const list = await testApp.app.inject({
      method: 'GET',
      url: '/v1/admin/games?sort=sortOrder&pageSize=3',
      cookies: admin.cookies,
    });
    expect(list.statusCode, list.body).toBe(200);
    const listed = list.json<{ data: Array<{ id: string }> }>().data.map((game) => game.id);
    expect(listed).toEqual([third.id, first.id, second.id]);

    const [audit] = await database.client.auditLog.findMany({
      where: { action: 'games.reordered' },
      orderBy: { createdAt: 'desc' },
      take: 1,
    });
    expect(audit).toMatchObject({
      adminUserId: admin.adminUserId,
      entityType: 'game',
      entityId: null,
      details: { orderedGameIds: [third.id, first.id, second.id] },
    });

    // A new save replaces the old order.
    expect((await order([other.id])).statusCode).toBe(204);
    const again = await sortOrders();
    expect(again.get(other.id)).toBe(0);
    expect([again.get(third.id), again.get(first.id), again.get(second.id)]).toEqual([1, 1, 1]);
  });

  it('saves nothing when an id is unknown or in the bin', async () => {
    const kept = await createBareGame();
    const binned = await createBareGame();
    await database.client.game.update({
      where: { id: binned.id },
      data: { deletedAt: new Date() },
    });
    expect((await order([kept.id])).statusCode).toBe(204);
    const before = await sortOrders();

    const response = await order([binned.id, kept.id, UNKNOWN_ID]);

    expect(response.statusCode, response.body).toBe(400);
    expect(errorOf(response)).toMatchObject({
      code: 'VALIDATION_ERROR',
      details: { orderedGameIds: [binned.id, UNKNOWN_ID] },
    });
    expect(await sortOrders()).toEqual(before);
  });

  it('runs two saves at once one after the other', async () => {
    const [left, right] = await Promise.all([createBareGame(), createBareGame()]);

    const responses = await Promise.all([order([left.id, right.id]), order([right.id, left.id])]);

    expect(responses.map((response) => response.statusCode)).toEqual([204, 204]);
    const orders = await sortOrders();
    expect([orders.get(left.id), orders.get(right.id)].sort()).toEqual([0, 1]);
  });

  it('gives a new or copied game the position of the games nobody placed (P3-BE-02)', async () => {
    const [first, second] = await Promise.all([createBareGame(), createBareGame()]);
    expect((await order([first.id, second.id])).statusCode).toBe(204);

    const created = await testApp.app.inject({
      method: 'POST',
      url: '/v1/admin/games',
      cookies: admin.cookies,
      headers: admin.writeHeaders,
      payload: { title: `Ordered ${unique()}`, integrationMethod: 'ZIP_UPLOAD' },
    });
    expect(created.statusCode, created.body).toBe(201);
    const createdId = created.json<{ data: { id: string } }>().data.id;

    const copied = await testApp.app.inject({
      method: 'POST',
      url: `/v1/admin/games/${first.id}/duplicate`,
      cookies: admin.cookies,
      headers: admin.writeHeaders,
    });
    expect(copied.statusCode, copied.body).toBe(201);
    const copiedId = copied.json<{ data: { id: string } }>().data.id;

    const orders = await sortOrders();
    expect([orders.get(first.id), orders.get(second.id)]).toEqual([0, 1]);
    // Not 0, as before: the new games rank with the unplaced ones, not with the placed ones.
    expect([orders.get(createdId), orders.get(copiedId)]).toEqual([2, 2]);
  });

  it('needs games.edit and refuses a repeated or empty list', async () => {
    const viewer = await signIn(['games.view', 'games.publish']);
    const game = await createBareGame();
    expect((await order([game.id], viewer)).statusCode).toBe(403);
    expect((await order([game.id, game.id])).statusCode).toBe(400);
    expect((await order([])).statusCode).toBe(400);
  });
});
