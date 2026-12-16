/**
 * P2-BE-09: the admin games module against a real database. Every test makes its own games, categories
 * and media, so the tests do not depend on each other.
 */
import { randomBytes } from 'node:crypto';

import {
  AdminGameListItemSchema,
  AdminGameSchema,
  dataOf,
  ErrorBodySchema,
  listOf,
  RuntimeConfigSchema,
  SUPER_ADMIN_ROLE_KEY,
  type AdminGame,
} from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();

const GameBody = dataOf(AdminGameSchema);
const ListBody = listOf(AdminGameListItemSchema);
const ConfigBody = dataOf(RuntimeConfigSchema);

function unique(): string {
  return randomBytes(5).toString('hex');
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

async function createGame(
  testApp: TestApp,
  actor: SignedInAdmin,
  fields: { title?: string; slug?: string } = {},
): Promise<AdminGame> {
  const response = await send(testApp, actor, 'POST', '/v1/admin/games', {
    title: fields.title ?? `Game ${unique()}`,
    integrationMethod: 'ZIP_UPLOAD',
    ...(fields.slug === undefined ? {} : { slug: fields.slug }),
  });
  expect(response.statusCode, response.body).toBe(201);
  return GameBody.parse(response.json()).data;
}

async function patch(
  testApp: TestApp,
  actor: SignedInAdmin,
  game: AdminGame,
  change: object,
): Promise<AdminGame> {
  const response = await send(testApp, actor, 'PATCH', `/v1/admin/games/${game.id}`, {
    ...change,
    updatedAt: game.updatedAt,
  });
  expect(response.statusCode, response.body).toBe(200);
  return GameBody.parse(response.json()).data;
}

async function createCategory(name = `Category ${unique()}`) {
  return database.client.category.create({ data: { slug: `c-${unique()}`, name } });
}

async function createTag() {
  return database.client.tag.create({ data: { slug: `t-${unique()}`, name: `Tag ${unique()}` } });
}

async function createAsset(
  kind: 'IMAGE' | 'GIF' = 'IMAGE',
  status: 'READY' | 'PROCESSING' = 'READY',
) {
  return database.client.mediaAsset.create({
    data: {
      kind,
      status,
      storagePrefix: `media/2026/12/${unique()}/`,
      originalFileName: 'image.png',
      mimeType: 'image/png',
      sizeBytes: 100n,
      checksumSha256: '',
    },
  });
}

/** Publishes a game straight in the database (the publication workflow is P2-BE-21). */
async function markPublished(gameId: string) {
  await database.client.game.update({
    where: { id: gameId },
    data: {
      status: 'PUBLISHED',
      publishedAt: new Date(),
      integrationMethod: 'EXTERNAL_URL',
      externalUrl: 'https://example.com/game',
    },
  });
}

describe('create, read and edit', () => {
  it('creates a draft with a permanent game key and a slug from its title, and audits it', async () => {
    const { testApp, actor } = await setUp();
    const marker = unique();
    const game = await createGame(testApp, actor, { title: `Puzzle Run ${marker}` });
    expect(game).toMatchObject({
      slug: `puzzle-run-${marker}`,
      status: 'DRAFT',
      integrationMethod: 'ZIP_UPLOAD',
      language: 'en',
      isAdsEnabled: true,
      activeBuild: null,
      categories: [],
      media: [],
    });
    expect(game.gameKey).toMatch(/^g[a-z0-9]{9}$/);
    const fetched = await send(testApp, actor, 'GET', `/v1/admin/games/${game.id}`);
    expect(GameBody.parse(fetched.json()).data).toEqual(game);
    expect(
      await database.client.auditLog.count({
        where: { action: 'games.created', entityId: game.id },
      }),
    ).toBe(1);

    const taken = await send(testApp, actor, 'POST', '/v1/admin/games', {
      title: 'Other',
      slug: game.slug,
      integrationMethod: 'ZIP_UPLOAD',
    });
    expect(taken.statusCode).toBe(409);
    expect(errorCode(taken)).toBe('SLUG_TAKEN');
    const noSlug = await send(testApp, actor, 'POST', '/v1/admin/games', {
      title: '!!!',
      integrationMethod: 'ZIP_UPLOAD',
    });
    expect(noSlug.statusCode).toBe(400);
    await testApp.close();
  });

  it('edits fields, sanitises HTML, moves contentUpdatedAt, and refuses a stale form', async () => {
    const { testApp, actor } = await setUp();
    const game = await createGame(testApp, actor);
    const changed = await patch(testApp, actor, game, {
      shortDescription: 'Jump and run.',
      longDescriptionHtml: '<p onclick="alert(1)">Fun</p><script>alert(1)</script>',
      controls: [{ key: 'Space', action: 'Jump' }],
      developerName: 'Studio North',
      supportedDevices: ['DESKTOP', 'PHONE'],
      releasedAt: '2026-11-30',
      gameType: 'GODOT',
    });
    expect(changed).toMatchObject({
      shortDescription: 'Jump and run.',
      longDescriptionHtml: '<p>Fun</p>',
      controls: [{ key: 'Space', action: 'Jump' }],
      developerName: 'Studio North',
      supportedDevices: ['DESKTOP', 'PHONE'],
      releasedAt: '2026-11-30',
      gameType: 'GODOT',
    });
    expect(changed.contentUpdatedAt).not.toBeNull();
    const notContent = await patch(testApp, actor, changed, { isFeatured: true });
    expect(notContent.contentUpdatedAt).toBe(changed.contentUpdatedAt);

    const stale = await send(testApp, actor, 'PATCH', `/v1/admin/games/${game.id}`, {
      title: 'Too late',
      updatedAt: game.updatedAt,
    });
    expect(stale.statusCode).toBe(409);
    expect(errorCode(stale)).toBe('STALE_UPDATE');

    const entry = await database.client.auditLog.findFirstOrThrow({
      where: { action: 'games.updated', entityId: game.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(entry.details).toMatchObject({
      before: { developerName: '' },
      after: { developerName: 'Studio North' },
    });
    await testApp.close();
  });

  it('sets the engine on the active build too, and keeps a live game’s method', async () => {
    const { testApp, actor } = await setUp();
    const game = await createGame(testApp, actor);
    const build = await database.client.gameBuild.create({
      data: {
        gameId: game.id,
        versionNumber: 1,
        status: 'READY',
        storagePrefix: '',
        entryPoint: 'index.html',
        detectedGameType: 'PHASER',
      },
    });
    await database.client.game.update({
      where: { id: game.id },
      data: { activeBuildId: build.id, gameType: 'PHASER' },
    });
    const loaded = GameBody.parse(
      (await send(testApp, actor, 'GET', `/v1/admin/games/${game.id}`)).json(),
    ).data;
    expect(loaded.activeBuild).toMatchObject({
      id: build.id,
      entryPoint: 'index.html',
      detectedGameType: 'PHASER',
    });
    const override = async () =>
      (await database.client.gameBuild.findUniqueOrThrow({ where: { id: build.id } }))
        .gameTypeOverride;

    const godot = await patch(testApp, actor, loaded, { gameType: 'GODOT' });
    expect(godot.gameType).toBe('GODOT');
    expect(await override()).toBe('GODOT');
    // The detected engine, chosen or by no choice, clears the override.
    const detected = await patch(testApp, actor, godot, { gameType: 'PHASER' });
    expect(detected.gameType).toBe('PHASER');
    expect(await override()).toBeNull();
    const again = await patch(testApp, actor, detected, { gameType: 'GODOT' });
    const cleared = await patch(testApp, actor, again, { gameType: null });
    expect(cleared.gameType).toBe('PHASER');
    expect(await override()).toBeNull();

    // A draft may change how it is added; a published or scheduled game may not.
    const external = await patch(testApp, actor, cleared, { integrationMethod: 'EXTERNAL_URL' });
    expect(external.integrationMethod).toBe('EXTERNAL_URL');
    for (const status of ['PUBLISHED', 'SCHEDULED'] as const) {
      const live = await database.client.game.update({
        where: { id: game.id },
        data: {
          status,
          externalUrl: 'https://example.com/game',
          ...(status === 'PUBLISHED'
            ? { publishedAt: new Date(), scheduledPublishAt: null }
            : { publishedAt: null, scheduledPublishAt: new Date(Date.now() + 86_400_000) }),
        },
        select: { updatedAt: true },
      });
      const refused = await send(testApp, actor, 'PATCH', `/v1/admin/games/${game.id}`, {
        integrationMethod: 'ZIP_UPLOAD',
        updatedAt: live.updatedAt.toISOString(),
      });
      expect(refused.statusCode, refused.body).toBe(409);
      expect(errorCode(refused)).toBe('INVALID_STATE_TRANSITION');
      // Sending the method it already has is no change.
      const same = await send(testApp, actor, 'PATCH', `/v1/admin/games/${game.id}`, {
        integrationMethod: 'EXTERNAL_URL',
        supportedDevices: ['DESKTOP'],
        updatedAt: live.updatedAt.toISOString(),
      });
      expect(same.statusCode, same.body).toBe(200);
    }
  });

  it('refuses a slug another game uses', async () => {
    const { testApp, actor } = await setUp();
    const first = await createGame(testApp, actor);
    const second = await createGame(testApp, actor);
    const response = await send(testApp, actor, 'PATCH', `/v1/admin/games/${second.id}`, {
      slug: first.slug,
      updatedAt: second.updatedAt,
    });
    expect(response.statusCode).toBe(409);
    expect(errorCode(response)).toBe('SLUG_TAKEN');
    await testApp.close();
  });
});

describe('categories and tags', () => {
  it('needs the primary category among the categories, and existing categories and tags', async () => {
    const { testApp, actor } = await setUp();
    const game = await createGame(testApp, actor);
    const [puzzle, racing] = await Promise.all([
      createCategory('Puzzle'),
      createCategory('Racing'),
    ]);
    const tag = await createTag();

    const outside = await send(testApp, actor, 'PATCH', `/v1/admin/games/${game.id}`, {
      categoryIds: [puzzle.id],
      primaryCategoryId: racing.id,
      updatedAt: game.updatedAt,
    });
    expect(outside.statusCode).toBe(400);
    const unknown = await send(testApp, actor, 'PATCH', `/v1/admin/games/${game.id}`, {
      tagIds: ['018f0000-0000-7000-8000-000000000000'],
      updatedAt: game.updatedAt,
    });
    expect(unknown.statusCode).toBe(400);

    const saved = await patch(testApp, actor, game, {
      categoryIds: [racing.id, puzzle.id],
      primaryCategoryId: racing.id,
      tagIds: [tag.id],
    });
    expect(saved.categories.map((category) => category.name)).toEqual(['Puzzle', 'Racing']);
    expect(saved.primaryCategoryId).toBe(racing.id);
    expect(saved.tags.map((item) => item.id)).toEqual([tag.id]);

    // Dropping the primary category from the list without choosing another is refused.
    const dropped = await send(testApp, actor, 'PATCH', `/v1/admin/games/${game.id}`, {
      categoryIds: [puzzle.id],
      updatedAt: saved.updatedAt,
    });
    expect(dropped.statusCode).toBe(400);
    await testApp.close();
  });

  it('recounts the published games of categories and tags when a published game changes', async () => {
    const { testApp, actor } = await setUp();
    const game = await createGame(testApp, actor);
    const [first, second] = await Promise.all([createCategory(), createCategory()]);
    const tag = await createTag();
    await markPublished(game.id);
    const published = GameBody.parse(
      (await send(testApp, actor, 'GET', `/v1/admin/games/${game.id}`)).json(),
    ).data;
    const linked = await patch(testApp, actor, published, {
      categoryIds: [first.id],
      tagIds: [tag.id],
    });
    const countOf = async (id: string) =>
      (await database.client.category.findUniqueOrThrow({ where: { id } })).gamesCount;
    expect(await countOf(first.id)).toBe(1n);
    expect(
      (await database.client.tag.findUniqueOrThrow({ where: { id: tag.id } })).gamesCount,
    ).toBe(1n);

    await patch(testApp, actor, linked, { categoryIds: [second.id] });
    expect([await countOf(first.id), await countOf(second.id)]).toEqual([0n, 1n]);

    expect((await send(testApp, actor, 'DELETE', `/v1/admin/games/${game.id}`)).statusCode).toBe(
      204,
    );
    expect(await countOf(second.id)).toBe(0n);
    expect(
      (await send(testApp, actor, 'POST', `/v1/admin/games/${game.id}/restore`)).statusCode,
    ).toBe(200);
    expect(await countOf(second.id)).toBe(1n);
    await testApp.close();
  });
});

describe('the game table', () => {
  it('filters by search, status, type, category, developer and newest build status', async () => {
    const { testApp, actor } = await setUp();
    const marker = unique();
    const alpha = await createGame(testApp, actor, { title: `Alpha ${marker}` });
    const beta = await createGame(testApp, actor, { title: `Beta ${marker}` });
    const gamma = await createGame(testApp, actor, { title: `Gamma ${marker}` });
    const category = await createCategory();
    await patch(testApp, actor, alpha, {
      categoryIds: [category.id],
      primaryCategoryId: category.id,
      gameType: 'UNITY_WEBGL',
      developerName: `Maker ${marker}`,
    });
    await markPublished(beta.id);
    // gamma's newest build failed; an older one was ready.
    for (const [versionNumber, status] of [
      [1, 'READY'],
      [2, 'FAILED'],
    ] as const) {
      await database.client.gameBuild.create({
        data: { gameId: gamma.id, versionNumber, status, storagePrefix: '' },
      });
      await new Promise((resolve) => setTimeout(resolve, 5));
    }

    const titles = async (query: string): Promise<string[]> => {
      const response = await send(testApp, actor, 'GET', `/v1/admin/games?q=${marker}&${query}`);
      expect(response.statusCode, response.body).toBe(200);
      return ListBody.parse(response.json()).data.map((item) => item.title);
    };
    expect(await titles('sort=title')).toEqual([
      `Alpha ${marker}`,
      `Beta ${marker}`,
      `Gamma ${marker}`,
    ]);
    expect(await titles('sort=-title')).toEqual([
      `Gamma ${marker}`,
      `Beta ${marker}`,
      `Alpha ${marker}`,
    ]);
    expect(await titles('status=PUBLISHED')).toEqual([`Beta ${marker}`]);
    expect(await titles('gameType=UNITY_WEBGL')).toEqual([`Alpha ${marker}`]);
    expect(await titles(`categoryId=${category.id}`)).toEqual([`Alpha ${marker}`]);
    expect(await titles(`developer=maker%20${marker}`)).toEqual([`Alpha ${marker}`]);
    expect(await titles('buildStatus=FAILED')).toEqual([`Gamma ${marker}`]);
    expect(await titles('buildStatus=READY')).toEqual([]);
    // The Featured filter (P3-BE-17).
    await database.client.game.update({ where: { id: beta.id }, data: { isFeatured: true } });
    expect(await titles('featured=true')).toEqual([`Beta ${marker}`]);
    expect(await titles('featured=false&sort=title')).toEqual([
      `Alpha ${marker}`,
      `Gamma ${marker}`,
    ]);
    expect((await send(testApp, actor, 'GET', '/v1/admin/games?featured=yes')).statusCode).toBe(
      400,
    );
    // Drafts have no publish time and come last in both directions.
    expect((await titles('sort=-publishedAt'))[0]).toBe(`Beta ${marker}`);
    expect((await titles('sort=publishedAt'))[0]).toBe(`Beta ${marker}`);

    const list = ListBody.parse(
      (await send(testApp, actor, 'GET', `/v1/admin/games?q=${marker}&sort=title`)).json(),
    );
    expect(list.data[0]).toMatchObject({
      primaryCategory: { id: category.id },
      latestBuildStatus: null,
    });
    expect(list.data[2]?.latestBuildStatus).toBe('FAILED');
    // Each row carries when the game was created, for the Created column (P2-AD-09).
    const created = await database.client.game.findMany({
      where: { title: { endsWith: marker } },
      select: { title: true, createdAt: true },
      orderBy: { title: 'asc' },
    });
    expect(list.data.map((item) => item.createdAt)).toEqual(
      created.map((game) => game.createdAt.toISOString()),
    );
    const badSort = await send(testApp, actor, 'GET', '/v1/admin/games?sort=gameKey');
    expect(badSort.statusCode).toBe(400);
    await testApp.close();
  });
});

describe('the bin', () => {
  it('hides a deleted game, brings it back, and refuses a restore onto a taken slug', async () => {
    const { testApp, actor } = await setUp();
    const marker = unique();
    const game = await createGame(testApp, actor, { title: `Bin ${marker}` });
    expect((await send(testApp, actor, 'DELETE', `/v1/admin/games/${game.id}`)).statusCode).toBe(
      204,
    );
    const visible = ListBody.parse(
      (await send(testApp, actor, 'GET', `/v1/admin/games?q=${marker}`)).json(),
    );
    expect(visible.meta.total).toBe(0);
    const bin = ListBody.parse(
      (await send(testApp, actor, 'GET', `/v1/admin/games?q=${marker}&deleted=only`)).json(),
    );
    expect(bin.data.map((item) => item.id)).toEqual([game.id]);
    const edit = await send(testApp, actor, 'PATCH', `/v1/admin/games/${game.id}`, {
      title: 'x',
      updatedAt: game.updatedAt,
    });
    expect(edit.statusCode).toBe(404);

    // Another game takes the slug while this one is in the bin.
    const other = await createGame(testApp, actor, { title: 'Other', slug: game.slug });
    const blocked = await send(testApp, actor, 'POST', `/v1/admin/games/${game.id}/restore`);
    expect(blocked.statusCode).toBe(409);
    expect(ErrorBodySchema.parse(blocked.json()).error).toMatchObject({
      code: 'SLUG_TAKEN',
      message: 'Another game now uses this slug. Change that game’s slug first.',
    });
    await send(testApp, actor, 'DELETE', `/v1/admin/games/${other.id}`);

    const restored = await send(testApp, actor, 'POST', `/v1/admin/games/${game.id}/restore`);
    expect(restored.statusCode).toBe(200);
    expect(GameBody.parse(restored.json()).data.deletedAt).toBeNull();
    const again = await send(testApp, actor, 'POST', `/v1/admin/games/${game.id}/restore`);
    expect(again.statusCode).toBe(409);
    expect(
      await database.client.auditLog.count({
        where: { action: { in: ['games.deleted', 'games.restored'] }, entityId: game.id },
      }),
    ).toBe(2);
    await testApp.close();
  });
});

describe('delete forever', () => {
  async function binnedGameWithBuild(testApp: TestApp, actor: SignedInAdmin) {
    const game = await createGame(testApp, actor);
    const asset = await createAsset();
    expect(
      (
        await send(testApp, actor, 'PUT', `/v1/admin/games/${game.id}/media`, {
          items: [{ role: 'ICON', mediaAssetId: asset.id }],
          updatedAt: game.updatedAt,
        })
      ).statusCode,
    ).toBe(200);
    const session = await database.client.uploadSession.create({
      data: {
        purpose: 'GAME_BUILD',
        kind: 'ZIP',
        status: 'COMPLETED',
        gameId: game.id,
        storageKey: '',
        fileName: 'game.zip',
        declaredSizeBytes: 3n,
        createdByAdminId: actor.adminUserId,
        expiresAt: new Date(Date.now() + 3_600_000),
        completedAt: new Date(),
      },
    });
    const build = await database.client.gameBuild.create({
      data: {
        gameId: game.id,
        versionNumber: 1,
        status: 'READY',
        uploadSessionId: session.id,
        storagePrefix: `games/${game.gameKey}/builds/x/`,
        entryPoint: 'index.html',
      },
    });
    await database.client.game.update({
      where: { id: game.id },
      data: { activeBuildId: build.id },
    });
    await database.client.gameRuntimeConfig.create({ data: { gameId: game.id } });
    const tag = await createTag();
    await database.client.gameTag.create({ data: { gameId: game.id, tagId: tag.id } });
    expect((await send(testApp, actor, 'DELETE', `/v1/admin/games/${game.id}`)).statusCode).toBe(
      204,
    );
    return { game, build, session, asset, tag };
  }

  it('deletes a game in the bin with everything it owns, queues its files for removal and audits it', async () => {
    const { testApp, actor } = await setUp();
    const { game, build, session, asset, tag } = await binnedGameWithBuild(testApp, actor);
    const jobsBefore = testApp.jobs.length;

    const response = await send(
      testApp,
      actor,
      'POST',
      `/v1/admin/games/${game.id}/delete-forever`,
    );

    expect(response.statusCode, response.body).toBe(204);
    expect(await database.client.game.count({ where: { id: game.id } })).toBe(0);
    expect(await database.client.gameBuild.count({ where: { id: build.id } })).toBe(0);
    expect(await database.client.uploadSession.count({ where: { id: session.id } })).toBe(0);
    expect(await database.client.gameMedia.count({ where: { gameId: game.id } })).toBe(0);
    expect(await database.client.gameRuntimeConfig.count({ where: { gameId: game.id } })).toBe(0);
    expect(await database.client.gameTag.count({ where: { gameId: game.id } })).toBe(0);
    expect(await database.client.tag.count({ where: { id: tag.id } })).toBe(1);
    // The media library keeps the image: other games and pages may use it.
    expect(await database.client.mediaAsset.count({ where: { id: asset.id } })).toBe(1);
    expect(testApp.jobs.slice(jobsBefore)).toEqual([
      {
        name: 'delete-game-files',
        payload: { gameId: game.id, gameKey: game.gameKey, buildIds: [build.id] },
        replaceFinished: true,
        delayMs: 15_000,
      },
    ]);
    const entry = await database.client.auditLog.findFirstOrThrow({
      where: { action: 'games.deleted_forever', entityId: game.id },
    });
    expect(entry.details).toMatchObject({
      before: { title: game.title, slug: game.slug, gameKey: game.gameKey, builds: 1 },
    });

    const again = await send(testApp, actor, 'POST', `/v1/admin/games/${game.id}/delete-forever`);
    expect(again.statusCode).toBe(404);
    await testApp.close();
  });

  it('refuses a game that is not in the bin, or one with a build or upload still running', async () => {
    const { testApp, actor } = await setUp();
    const live = await createGame(testApp, actor);
    const notInBin = await send(
      testApp,
      actor,
      'POST',
      `/v1/admin/games/${live.id}/delete-forever`,
    );
    expect(notInBin.statusCode).toBe(409);
    expect(ErrorBodySchema.parse(notInBin.json()).error).toMatchObject({
      code: 'INVALID_STATE_TRANSITION',
      message: 'Only a game in the bin can be deleted forever. Move it to the bin first.',
    });

    const { game, build } = await binnedGameWithBuild(testApp, actor);
    await database.client.gameBuild.update({
      where: { id: build.id },
      data: { status: 'PROCESSING' },
    });
    const busy = await send(testApp, actor, 'POST', `/v1/admin/games/${game.id}/delete-forever`);
    expect(busy.statusCode).toBe(409);
    expect(ErrorBodySchema.parse(busy.json()).error.message).toMatch(
      /still uploading or being processed/u,
    );

    await database.client.gameBuild.update({ where: { id: build.id }, data: { status: 'FAILED' } });
    const upload = await database.client.uploadSession.create({
      data: {
        purpose: 'GAME_BUILD',
        kind: 'ZIP',
        gameId: game.id,
        storageKey: '',
        fileName: 'next.zip',
        declaredSizeBytes: 3n,
        createdByAdminId: actor.adminUserId,
        expiresAt: new Date(Date.now() + 3_600_000),
      },
    });
    expect(
      (await send(testApp, actor, 'POST', `/v1/admin/games/${game.id}/delete-forever`)).statusCode,
    ).toBe(409);

    await database.client.uploadSession.update({
      where: { id: upload.id },
      data: { status: 'EXPIRED' },
    });
    const unknown = await send(
      testApp,
      actor,
      'POST',
      '/v1/admin/games/0190f0f0-0000-7000-8000-0000000000ff/delete-forever',
    );
    expect(unknown.statusCode).toBe(404);
    expect(testApp.jobs.filter((job) => job.name === 'delete-game-files')).toEqual([]);
    expect(
      (await send(testApp, actor, 'POST', `/v1/admin/games/${game.id}/delete-forever`)).statusCode,
    ).toBe(204);
    await testApp.close();
  });

  it('deletes nothing and answers 503 when the job cannot be queued', async () => {
    const { testApp, actor } = await setUp();
    const { game, build } = await binnedGameWithBuild(testApp, actor);
    const failingApp = await buildTestApp({
      database: database.client,
      redis,
      jobs: {
        enqueue: () => Promise.reject(new Error('Redis is down')),
        close: () => Promise.resolve(),
      },
    });
    try {
      const response = await send(
        failingApp,
        actor,
        'POST',
        `/v1/admin/games/${game.id}/delete-forever`,
      );
      expect(response.statusCode).toBe(503);
      expect(errorCode(response)).toBe('SERVICE_UNAVAILABLE');
      expect(await database.client.game.count({ where: { id: game.id } })).toBe(1);
      expect(await database.client.gameBuild.count({ where: { id: build.id } })).toBe(1);
      expect(
        await database.client.auditLog.count({
          where: { action: 'games.deleted_forever', entityId: game.id },
        }),
      ).toBe(0);
    } finally {
      await failingApp.close();
    }
    await testApp.close();
  });
});

describe('duplicate', () => {
  it('copies the fields, catalogue, media and runtime config, with a new key and no builds', async () => {
    const { testApp, actor } = await setUp();
    const source = await createGame(testApp, actor);
    const category = await createCategory();
    const tag = await createTag();
    const icon = await createAsset();
    const edited = await patch(testApp, actor, source, {
      longDescriptionHtml: '<p>Story</p>',
      categoryIds: [category.id],
      primaryCategoryId: category.id,
      tagIds: [tag.id],
      licenseInfo: 'MIT',
    });
    const withIcon = await send(testApp, actor, 'PUT', `/v1/admin/games/${source.id}/media`, {
      items: [{ role: 'ICON', mediaAssetId: icon.id }],
      updatedAt: edited.updatedAt,
    });
    expect(withIcon.statusCode, withIcon.body).toBe(200);
    await send(testApp, actor, 'PUT', `/v1/admin/games/${source.id}/runtime-config`, {
      ...RuntimeConfigSchema.parse(
        ConfigBody.parse(
          (await send(testApp, actor, 'GET', `/v1/admin/games/${source.id}/runtime-config`)).json(),
        ).data,
      ),
      aspectRatio: '4:3',
    });
    await database.client.gameBuild.create({
      data: { gameId: source.id, versionNumber: 1, status: 'READY', storagePrefix: '' },
    });
    await database.client.game.update({ where: { id: source.id }, data: { isIndexable: false } });

    const response = await send(testApp, actor, 'POST', `/v1/admin/games/${source.id}/duplicate`);
    expect(response.statusCode, response.body).toBe(201);
    const copy = GameBody.parse(response.json()).data;
    expect(copy).toMatchObject({
      title: `${edited.title} (copy)`,
      slug: `${edited.slug}-copy`,
      status: 'DRAFT',
      longDescriptionHtml: '<p>Story</p>',
      primaryCategoryId: category.id,
      licenseInfo: 'MIT',
      activeBuild: null,
    });
    expect(copy.gameKey).not.toBe(source.gameKey);
    expect(copy.tags.map((item) => item.id)).toEqual([tag.id]);
    expect(copy.media.map((item) => [item.role, item.asset.id])).toEqual([['ICON', icon.id]]);
    expect(await database.client.gameBuild.count({ where: { gameId: copy.id } })).toBe(0);
    expect(
      (await database.client.game.findUniqueOrThrow({ where: { id: copy.id } })).isIndexable,
    ).toBe(false);
    const config = ConfigBody.parse(
      (await send(testApp, actor, 'GET', `/v1/admin/games/${copy.id}/runtime-config`)).json(),
    ).data;
    expect(config.aspectRatio).toBe('4:3');

    const second = await send(testApp, actor, 'POST', `/v1/admin/games/${source.id}/duplicate`);
    expect(GameBody.parse(second.json()).data.slug).toBe(`${edited.slug}-copy-2`);
    expect(
      await database.client.auditLog.count({
        where: {
          action: 'games.duplicated',
          details: { path: ['sourceGameId'], equals: source.id },
        },
      }),
    ).toBe(2);
    await testApp.close();
  });
});

describe('media roles', () => {
  it('sets roles in order, takes a GIF preview, and refuses unready or unfit files', async () => {
    const { testApp, actor } = await setUp();
    const game = await createGame(testApp, actor);
    const [icon, shotA, shotB, gif, still, pending] = await Promise.all([
      createAsset(),
      createAsset(),
      createAsset(),
      createAsset('GIF'),
      createAsset(),
      createAsset('IMAGE', 'PROCESSING'),
    ]);
    const url = `/v1/admin/games/${game.id}/media`;
    const saved = await send(testApp, actor, 'PUT', url, {
      items: [
        { role: 'SCREENSHOT', mediaAssetId: shotB.id },
        { role: 'ICON', mediaAssetId: icon.id },
        { role: 'SCREENSHOT', mediaAssetId: shotA.id },
        { role: 'PREVIEW_VIDEO', mediaAssetId: gif.id },
      ],
      updatedAt: game.updatedAt,
    });
    expect(saved.statusCode, saved.body).toBe(200);
    const savedGame = GameBody.parse(saved.json()).data;
    expect(
      savedGame.media.filter((item) => item.role === 'SCREENSHOT').map((item) => item.asset.id),
    ).toEqual([shotB.id, shotA.id]);
    // A media save is a game edit: the game's version moves, so other open forms see the change.
    expect(savedGame.updatedAt).not.toBe(game.updatedAt);
    const { updatedAt } = savedGame;

    // A save made from the version before is refused and changes nothing.
    const stale = await send(testApp, actor, 'PUT', url, { items: [], updatedAt: game.updatedAt });
    expect(errorCode(stale)).toBe('STALE_UPDATE');
    expect(await database.client.gameMedia.count({ where: { gameId: game.id } })).toBe(4);

    const stillPreview = await send(testApp, actor, 'PUT', url, {
      items: [{ role: 'PREVIEW_VIDEO', mediaAssetId: still.id }],
      updatedAt,
    });
    expect(stillPreview.statusCode).toBe(422);
    const notReady = await send(testApp, actor, 'PUT', url, {
      items: [{ role: 'ICON', mediaAssetId: pending.id }],
      updatedAt,
    });
    expect(notReady.statusCode).toBe(422);
    const missing = await send(testApp, actor, 'PUT', url, {
      items: [{ role: 'ICON', mediaAssetId: '018f0000-0000-7000-8000-000000000000' }],
      updatedAt,
    });
    expect(missing.statusCode).toBe(400);

    // The game now uses the icon, so the media library refuses to delete it.
    const deleteIcon = await send(testApp, actor, 'DELETE', `/v1/admin/media/${icon.id}`);
    expect(errorCode(deleteIcon)).toBe('MEDIA_IN_USE');

    const cleared = await send(testApp, actor, 'PUT', url, { items: [], updatedAt });
    expect(GameBody.parse(cleared.json()).data.media).toEqual([]);
    expect(
      await database.client.auditLog.count({
        where: { action: 'games.media_updated', entityId: game.id },
      }),
    ).toBe(2);
    await testApp.close();
  });
});

describe('runtime configuration', () => {
  it('shows the defaults, creates and changes the row with its own stale check', async () => {
    const { testApp, actor } = await setUp();
    const game = await createGame(testApp, actor);
    const url = `/v1/admin/games/${game.id}/runtime-config`;
    const defaults = ConfigBody.parse((await send(testApp, actor, 'GET', url)).json()).data;
    expect(defaults).toMatchObject({ aspectRatio: '16:9', orientation: 'ANY', updatedAt: null });

    const created = await send(testApp, actor, 'PUT', url, {
      ...defaults,
      orientation: 'LANDSCAPE',
      iframePermissions: ['MOTION_SENSORS'],
      networkAllowlist: ['api.example.com'],
      runtimeParameters: { level: '1' },
    });
    expect(created.statusCode, created.body).toBe(200);
    const saved = ConfigBody.parse(created.json()).data;
    expect(saved).toMatchObject({
      orientation: 'LANDSCAPE',
      networkAllowlist: ['api.example.com'],
    });
    expect(saved.updatedAt).not.toBeNull();

    // A second form that also loaded the defaults is now stale.
    const stale = await send(testApp, actor, 'PUT', url, { ...defaults, aspectRatio: '4:3' });
    expect(stale.statusCode).toBe(409);
    const changed = await send(testApp, actor, 'PUT', url, { ...saved, aspectRatio: '4:3' });
    expect(ConfigBody.parse(changed.json()).data.aspectRatio).toBe('4:3');
    const notAllowed = await send(testApp, actor, 'PUT', url, {
      ...saved,
      sandboxFlags: ['allow-top-navigation'],
    });
    expect(notAllowed.statusCode).toBe(400);
    const entry = await database.client.auditLog.findFirstOrThrow({
      where: { action: 'games.runtime_config_updated', entityId: game.id },
      orderBy: { createdAt: 'desc' },
    });
    expect(entry.details).toEqual({
      before: { aspectRatio: '16:9' },
      after: { aspectRatio: '4:3' },
    });
    await testApp.close();
  });
});

describe('permissions', () => {
  it('lets games.view read only, and needs the right permission for every change', async () => {
    const { testApp, actor } = await setUp();
    const game = await createGame(testApp, actor);
    const viewer = await loginAsAdmin(database.client, { permissions: ['games.view'] });
    const base = `/v1/admin/games/${game.id}`;
    const reads = await Promise.all([
      send(testApp, viewer, 'GET', '/v1/admin/games'),
      send(testApp, viewer, 'GET', base),
      send(testApp, viewer, 'GET', `${base}/runtime-config`),
    ]);
    expect(reads.map((response) => response.statusCode)).toEqual([200, 200, 200]);
    const writes = await Promise.all([
      send(testApp, viewer, 'POST', '/v1/admin/games', { title: 'x', integrationMethod: 'CUSTOM' }),
      send(testApp, viewer, 'PATCH', base, { title: 'x', updatedAt: game.updatedAt }),
      send(testApp, viewer, 'DELETE', base),
      send(testApp, viewer, 'POST', `${base}/restore`),
      send(testApp, viewer, 'POST', `${base}/delete-forever`),
      send(testApp, viewer, 'POST', `${base}/duplicate`),
      send(testApp, viewer, 'PUT', `${base}/media`, { items: [], updatedAt: game.updatedAt }),
      send(testApp, viewer, 'PUT', `${base}/runtime-config`, {}),
    ]);
    expect(writes.map((response) => response.statusCode)).toEqual([
      403, 403, 403, 403, 403, 403, 403, 403,
    ]);

    const nobody = await loginAsAdmin(database.client, { permissions: ['tags.manage'] });
    expect((await send(testApp, nobody, 'GET', '/v1/admin/games')).statusCode).toBe(403);
    await testApp.close();
  });
});
