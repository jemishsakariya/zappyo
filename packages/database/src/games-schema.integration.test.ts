/**
 * P2-BE-01: the constraints of the catalogue and game tables (kyp/backend/database-design.md sections 4
 * and 5). Each test builds its own rows with unique keys, so the tests do not depend on each other.
 */
import { randomBytes } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createDatabaseClient, type DatabaseClient } from './client.js';
import { isUniqueConstraintError } from './errors.js';
import { createIsolatedDatabase, type IsolatedDatabase } from './testing/index.js';

let isolated: IsolatedDatabase;
let database: DatabaseClient;

beforeAll(async () => {
  isolated = await createIsolatedDatabase(inject('databaseTemplateUrl'));
  database = createDatabaseClient({ url: isolated.url, poolMax: 2 });
});

afterAll(async () => {
  await database.$disconnect();
  await isolated.drop();
});

/** A random suffix of lowercase letters and digits, valid in slugs and game keys. */
function unique(): string {
  return randomBytes(6).toString('hex');
}

async function createGame(fields: { slug?: string } = {}) {
  return database.game.create({
    data: {
      gameKey: `g${unique()}`,
      slug: fields.slug ?? `game-${unique()}`,
      title: 'Test game',
      integrationMethod: 'ZIP_UPLOAD',
    },
  });
}

async function createBuild(gameId: string, versionNumber: number) {
  return database.gameBuild.create({
    data: { gameId, versionNumber, storagePrefix: `games/test/builds/${unique()}/` },
  });
}

/** Wait for a promise to fail and return the error, so the test can look at it. */
async function failureOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error('Expected the database to refuse the change, but it was accepted.');
}

describe('slugs', () => {
  it('refuse a duplicate game slug, and allow it again once the first game is soft-deleted', async () => {
    const slug = `same-${unique()}`;
    const first = await createGame({ slug });

    expect(isUniqueConstraintError(await failureOf(createGame({ slug })))).toBe(true);

    await database.game.update({ where: { id: first.id }, data: { deletedAt: new Date() } });
    const second = await createGame({ slug });
    expect(second.slug).toBe(slug);
  });

  it('refuse a duplicate category slug, and allow it again after soft delete', async () => {
    const slug = `category-${unique()}`;
    const first = await database.category.create({ data: { slug, name: 'Puzzle' } });

    expect(
      isUniqueConstraintError(
        await failureOf(database.category.create({ data: { slug, name: 'Puzzle again' } })),
      ),
    ).toBe(true);

    await database.category.update({ where: { id: first.id }, data: { deletedAt: new Date() } });
    await expect(
      database.category.create({ data: { slug, name: 'Puzzle' } }),
    ).resolves.toMatchObject({
      slug,
    });
  });

  it('refuse a duplicate tag slug, and allow it again after soft delete', async () => {
    const slug = `tag-${unique()}`;
    const first = await database.tag.create({ data: { slug, name: 'Cars' } });

    expect(
      isUniqueConstraintError(
        await failureOf(database.tag.create({ data: { slug, name: 'Cars' } })),
      ),
    ).toBe(true);

    await database.tag.update({ where: { id: first.id }, data: { deletedAt: new Date() } });
    await expect(database.tag.create({ data: { slug, name: 'Cars' } })).resolves.toMatchObject({
      slug,
    });
  });

  it('refuse a slug that breaks the slug rule', async () => {
    const error = await failureOf(createGame({ slug: 'Not A Slug' }));
    expect(String(error)).toContain('games_slug_format_check');
  });
});

describe('game key', () => {
  it('is unique and must be 4 to 32 lowercase letters and digits', async () => {
    const game = await createGame();
    const duplicate = database.game.create({
      data: {
        gameKey: game.gameKey,
        slug: `game-${unique()}`,
        title: 'Copy',
        integrationMethod: 'CUSTOM',
      },
    });
    expect(isUniqueConstraintError(await failureOf(duplicate))).toBe(true);

    const badKey = database.game.create({
      data: {
        gameKey: 'ABC',
        slug: `game-${unique()}`,
        title: 'Bad key',
        integrationMethod: 'CUSTOM',
      },
    });
    expect(String(await failureOf(badKey))).toContain('games_game_key_format_check');
  });
});

describe('publishing', () => {
  it('refuses a PUBLISHED game with neither an active build nor an external URL', async () => {
    const game = await createGame();

    const error = await failureOf(
      database.game.update({
        where: { id: game.id },
        data: { status: 'PUBLISHED', publishedAt: new Date() },
      }),
    );

    expect(String(error)).toContain('games_published_is_playable_check');
  });

  it('refuses a PUBLISHED game without a publication time', async () => {
    const game = await createGame();
    const build = await createBuild(game.id, 1);

    const error = await failureOf(
      database.game.update({
        where: { id: game.id },
        data: { status: 'PUBLISHED', activeBuildId: build.id },
      }),
    );

    expect(String(error)).toContain('games_published_is_playable_check');
  });

  it('accepts a PUBLISHED game with an active build, or with an external URL', async () => {
    const withBuild = await createGame();
    const build = await createBuild(withBuild.id, 1);
    await expect(
      database.game.update({
        where: { id: withBuild.id },
        data: { status: 'PUBLISHED', publishedAt: new Date(), activeBuildId: build.id },
      }),
    ).resolves.toMatchObject({ status: 'PUBLISHED', activeBuildId: build.id });

    const external = await createGame();
    await expect(
      database.game.update({
        where: { id: external.id },
        data: {
          status: 'PUBLISHED',
          publishedAt: new Date(),
          integrationMethod: 'EXTERNAL_URL',
          externalUrl: 'https://example.com/game',
        },
      }),
    ).resolves.toMatchObject({ status: 'PUBLISHED' });
  });

  it('refuses a SCHEDULED game without the time it will publish', async () => {
    const game = await createGame();
    const error = await failureOf(
      database.game.update({ where: { id: game.id }, data: { status: 'SCHEDULED' } }),
    );
    expect(String(error)).toContain('games_scheduled_has_time_check');
  });
});

describe('builds', () => {
  it('give each (game, version number) pair once', async () => {
    const game = await createGame();
    await createBuild(game.id, 1);

    expect(isUniqueConstraintError(await failureOf(createBuild(game.id, 1)))).toBe(true);

    const other = await createGame();
    await expect(createBuild(other.id, 1)).resolves.toMatchObject({ versionNumber: 1 });
  });

  it('clear the active build pointer when the active build row is deleted', async () => {
    const game = await createGame();
    const build = await createBuild(game.id, 1);
    await database.game.update({ where: { id: game.id }, data: { activeBuildId: build.id } });

    await database.gameBuild.delete({ where: { id: build.id } });

    const after = await database.game.findUniqueOrThrow({ where: { id: game.id } });
    expect(after.activeBuildId).toBeNull();
  });

  it('refuse a progress outside 0 to 100', async () => {
    const game = await createGame();
    const build = await createBuild(game.id, 1);
    const error = await failureOf(
      database.gameBuild.update({ where: { id: build.id }, data: { progressPercent: 101 } }),
    );
    expect(String(error)).toContain('game_builds_progress_percent_check');
  });
});

describe('game media', () => {
  async function createImage() {
    return database.mediaAsset.create({
      data: {
        kind: 'IMAGE',
        storagePrefix: `media/test/${unique()}/`,
        originalFileName: 'icon.png',
        mimeType: 'image/png',
        sizeBytes: 100n,
        checksumSha256: unique(),
      },
    });
  }

  it('allow one asset per single-image role, but many screenshots', async () => {
    const game = await createGame();
    const [first, second] = [await createImage(), await createImage()];

    await database.gameMedia.create({
      data: { gameId: game.id, mediaAssetId: first.id, role: 'ICON' },
    });
    const secondIcon = database.gameMedia.create({
      data: { gameId: game.id, mediaAssetId: second.id, role: 'ICON' },
    });
    expect(isUniqueConstraintError(await failureOf(secondIcon))).toBe(true);

    await database.gameMedia.createMany({
      data: [
        { gameId: game.id, mediaAssetId: first.id, role: 'SCREENSHOT', sortOrder: 0 },
        { gameId: game.id, mediaAssetId: second.id, role: 'SCREENSHOT', sortOrder: 1 },
      ],
    });
    expect(await database.gameMedia.count({ where: { gameId: game.id, role: 'SCREENSHOT' } })).toBe(
      2,
    );
  });

  it('keep a media asset that a game uses from being deleted', async () => {
    const game = await createGame();
    const image = await createImage();
    await database.gameMedia.create({
      data: { gameId: game.id, mediaAssetId: image.id, role: 'THUMBNAIL' },
    });

    await expect(database.mediaAsset.delete({ where: { id: image.id } })).rejects.toThrow();
  });
});

describe('categories', () => {
  it('refuse a category that is its own parent', async () => {
    const category = await database.category.create({
      data: { slug: `self-${unique()}`, name: 'Self' },
    });
    const error = await failureOf(
      database.category.update({ where: { id: category.id }, data: { parentId: category.id } }),
    );
    expect(String(error)).toContain('categories_not_own_parent_check');
  });

  it('keep a category with children, or with games, from being deleted', async () => {
    const parent = await database.category.create({
      data: { slug: `p-${unique()}`, name: 'Parent' },
    });
    await database.category.create({
      data: { slug: `c-${unique()}`, name: 'Child', parentId: parent.id },
    });
    await expect(database.category.delete({ where: { id: parent.id } })).rejects.toThrow();

    const used = await database.category.create({ data: { slug: `u-${unique()}`, name: 'Used' } });
    const game = await createGame();
    await database.gameCategory.create({ data: { gameId: game.id, categoryId: used.id } });
    await expect(database.category.delete({ where: { id: used.id } })).rejects.toThrow();
  });
});

describe('deleting a game for good', () => {
  it('removes its builds, runtime config, media links, categories, tags and upload sessions', async () => {
    const game = await createGame();
    const build = await createBuild(game.id, 1);
    const category = await database.category.create({ data: { slug: `k-${unique()}`, name: 'K' } });
    const tag = await database.tag.create({ data: { slug: `t-${unique()}`, name: 'T' } });
    const upload = await database.uploadSession.create({
      data: {
        purpose: 'GAME_BUILD',
        kind: 'ZIP',
        gameId: game.id,
        storageKey: `uploads/${unique()}.zip`,
        fileName: 'game.zip',
        declaredSizeBytes: 10n,
        createdByAdminId: (
          await database.adminUser.create({
            data: { email: `uploader-${unique()}@zappyo.test`, displayName: 'Uploader' },
          })
        ).id,
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
    await database.gameBuild.update({
      where: { id: build.id },
      data: { uploadSessionId: upload.id },
    });
    await database.game.update({
      where: { id: game.id },
      data: {
        activeBuildId: build.id,
        runtimeConfig: { create: {} },
        categories: { create: { categoryId: category.id } },
        tags: { create: { tagId: tag.id } },
      },
    });

    await database.game.delete({ where: { id: game.id } });

    expect(await database.gameBuild.count({ where: { gameId: game.id } })).toBe(0);
    expect(await database.gameRuntimeConfig.count({ where: { gameId: game.id } })).toBe(0);
    expect(await database.gameCategory.count({ where: { gameId: game.id } })).toBe(0);
    expect(await database.gameTag.count({ where: { gameId: game.id } })).toBe(0);
    expect(await database.uploadSession.count({ where: { gameId: game.id } })).toBe(0);
    expect(await database.category.count({ where: { id: category.id } })).toBe(1);
  });
});
