/**
 * P2-BE-20: activating a build (a new version, or a rollback) against a real database, Redis and the local
 * Garage (BE-0005). Every test makes its own game.
 */
import { randomBytes } from 'node:crypto';

import { createStorage, parseStorageConfig, storageKeys, type Storage } from '@zappyo/storage';
import {
  ActivateBuildResultSchema,
  AdminBuildSummarySchema,
  dataOf,
  ErrorBodySchema,
  listOf,
  SUPER_ADMIN_ROLE_KEY,
  type BuildStatus,
  type GameType,
} from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { buildTestApp, TEST_INTERNAL_SECRET, type TestApp } from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');
const DOMAIN = (STORAGE_ENV.GAME_DOMAIN ?? '').replace(/:\d+$/, '');

const UNKNOWN_ID = '0190f0f0-0000-7000-8000-00000000000a';
const ActivateBody = dataOf(ActivateBuildResultSchema);

let storage: Storage;
let testApp: TestApp;
let admin: SignedInAdmin;

beforeAll(async () => {
  storage = createStorage(parseStorageConfig(STORAGE_ENV));
  testApp = await buildTestApp({ database: database.client, redis, environment: STORAGE_ENV });
  admin = await loginAsAdmin(database.client, { roleKeys: [SUPER_ADMIN_ROLE_KEY] });
});

afterAll(async () => {
  await testApp.close();
  storage.close();
});

function unique(): string {
  return randomBytes(6).toString('hex');
}

async function createGame(data: { deletedAt?: Date } = {}) {
  return database.client.game.create({
    data: {
      gameKey: `g${unique()}`,
      slug: `game-${unique()}`,
      title: 'Activation',
      integrationMethod: 'ZIP_UPLOAD',
      ...data,
    },
  });
}

interface BuildOptions {
  status?: BuildStatus;
  detected?: GameType;
  override?: GameType;
  filesDeletedAt?: Date;
}

async function createBuild(gameId: string, versionNumber: number, options: BuildOptions = {}) {
  const status = options.status ?? 'READY';
  return database.client.gameBuild.create({
    data: {
      gameId,
      versionNumber,
      status,
      storagePrefix: 'games/unused/',
      entryPoint: 'index.html',
      detectedGameType: options.detected ?? 'HTML5',
      ...(options.override === undefined ? {} : { gameTypeOverride: options.override }),
      ...(options.filesDeletedAt === undefined ? {} : { filesDeletedAt: options.filesDeletedAt }),
      uploadedByAdminId: admin.adminUserId,
    },
  });
}

function activate(gameId: string, buildId: string, actor = admin) {
  return testApp.app.inject({
    method: 'POST',
    url: `/v1/admin/games/${gameId}/builds/${buildId}/activate`,
    cookies: actor.cookies,
    headers: actor.writeHeaders,
  });
}

async function activated(gameId: string, buildId: string) {
  const response = await activate(gameId, buildId);
  expect(response.statusCode, response.body).toBe(200);
  return ActivateBody.parse(response.json()).data;
}

async function gameRow(gameId: string) {
  return database.client.game.findUniqueOrThrow({ where: { id: gameId } });
}

async function activationAudits(gameId: string) {
  const entries = await database.client.auditLog.findMany({
    where: { action: 'game_builds.activated' },
    orderBy: { createdAt: 'asc' },
  });
  return entries.filter(
    (entry) =>
      typeof entry.details === 'object' &&
      entry.details !== null &&
      Reflect.get(entry.details, 'gameId') === gameId,
  );
}

describe('POST …/builds/{buildId}/activate', () => {
  it("makes a ready build the game's active one, its engine the game's, and keeps the game's updatedAt", async () => {
    const game = await createGame();
    const build = await createBuild(game.id, 1, { detected: 'UNITY_WEBGL', override: 'GODOT' });
    const before = await gameRow(game.id);

    const result = await activated(game.id, build.id);

    expect(result).toEqual({ gameId: game.id, activeBuildId: build.id, previousBuildId: null });
    const after = await gameRow(game.id);
    expect(after.activeBuildId).toBe(build.id);
    expect(after.gameType).toBe('GODOT');
    expect(after.updatedAt.toISOString()).toBe(before.updatedAt.toISOString());
    const stored = await database.client.gameBuild.findUniqueOrThrow({ where: { id: build.id } });
    expect(stored.activatedAt).not.toBeNull();

    const audits = await activationAudits(game.id);
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      adminUserId: admin.adminUserId,
      entityType: 'game_build',
      entityId: build.id,
      summary: 'Activated version 1',
      details: {
        gameId: game.id,
        fromBuildId: null,
        fromVersion: null,
        toBuildId: build.id,
        toVersion: 1,
      },
    });
  });

  it('rolls back to an older build with the same call, and every build keeps its files', async () => {
    const game = await createGame();
    const first = await createBuild(game.id, 1, { detected: 'PHASER' });
    const second = await createBuild(game.id, 2, { detected: 'UNITY_WEBGL' });
    for (const build of [first, second]) {
      await storage.putObject(
        'games',
        storageKeys.buildFile(game.gameKey, build.id, 'index.html'),
        `<p>version ${String(build.versionNumber)}</p>`,
        { contentType: 'text/html; charset=utf-8' },
      );
    }

    await activated(game.id, first.id);
    expect(await activated(game.id, second.id)).toEqual({
      gameId: game.id,
      activeBuildId: second.id,
      previousBuildId: first.id,
    });
    expect((await gameRow(game.id)).gameType).toBe('UNITY_WEBGL');

    expect(await activated(game.id, first.id)).toEqual({
      gameId: game.id,
      activeBuildId: first.id,
      previousBuildId: second.id,
    });
    const after = await gameRow(game.id);
    expect(after.activeBuildId).toBe(first.id);
    expect(after.gameType).toBe('PHASER');

    const list = await testApp.app.inject({
      method: 'GET',
      url: `/v1/admin/games/${game.id}/builds`,
      cookies: admin.cookies,
    });
    const items = listOf(AdminBuildSummarySchema).parse(list.json()).data;
    expect(items.map((item) => [item.versionNumber, item.isActive])).toEqual([
      [2, false],
      [1, true],
    ]);

    for (const build of [first, second]) {
      const info = await storage.headObject(
        'games',
        storageKeys.buildFile(game.gameKey, build.id, 'index.html'),
      );
      expect(info).not.toBeNull();
    }

    const summaries = (await activationAudits(game.id)).map((entry) => entry.summary);
    expect(summaries).toEqual([
      'Activated version 1',
      'Activated version 2 (replacing version 1)',
      'Rolled back to version 1 (from version 2)',
    ]);
  });

  it('changes nothing when the build is already active', async () => {
    const game = await createGame();
    const build = await createBuild(game.id, 1);
    await activated(game.id, build.id);

    expect(await activated(game.id, build.id)).toEqual({
      gameId: game.id,
      activeBuildId: build.id,
      previousBuildId: build.id,
    });
    expect(await activationAudits(game.id)).toHaveLength(1);
  });

  it('refuses a build that is not ready or whose files were deleted, and leaves the pointer alone', async () => {
    const game = await createGame();
    const live = await createBuild(game.id, 1);
    await activated(game.id, live.id);

    const statuses: BuildStatus[] = [
      'UPLOADING',
      'QUEUED',
      'SCANNING',
      'PROCESSING',
      'FAILED',
      'REJECTED',
    ];
    for (const [index, status] of statuses.entries()) {
      const build = await createBuild(game.id, index + 2, { status });
      const response = await activate(game.id, build.id);
      expect(response.statusCode, status).toBe(409);
      expect(ErrorBodySchema.parse(response.json()).error).toMatchObject({
        code: 'INVALID_STATE_TRANSITION',
        message: 'Only a ready build can be activated.',
      });
    }
    const deleted = await createBuild(game.id, 20, { filesDeletedAt: new Date() });
    const response = await activate(game.id, deleted.id);
    expect(response.statusCode).toBe(409);
    expect(ErrorBodySchema.parse(response.json()).error.message).toMatch(/deleted/);

    expect((await gameRow(game.id)).activeBuildId).toBe(live.id);
    expect(await activationAudits(game.id)).toHaveLength(1);
  });

  it('answers 404 for a build of another game, an unknown build or game, and a game in the bin', async () => {
    const game = await createGame();
    const other = await createGame();
    const otherBuild = await createBuild(other.id, 1);
    const binned = await createGame({ deletedAt: new Date() });
    const binnedBuild = await createBuild(binned.id, 1);

    for (const [gameId, buildId] of [
      [game.id, otherBuild.id],
      [game.id, UNKNOWN_ID],
      [UNKNOWN_ID, otherBuild.id],
      [binned.id, binnedBuild.id],
    ] as const) {
      const response = await activate(gameId, buildId);
      expect(response.statusCode).toBe(404);
      expect(ErrorBodySchema.parse(response.json()).error.code).toBe('NOT_FOUND');
    }
    expect((await gameRow(game.id)).activeBuildId).toBeNull();
    expect((await gameRow(binned.id)).activeBuildId).toBeNull();
  });

  it('runs two activations at once one after the other, leaving one consistent pointer', async () => {
    for (let round = 0; round < 5; round += 1) {
      const game = await createGame();
      const first = await createBuild(game.id, 1);
      const second = await createBuild(game.id, 2);

      const responses = await Promise.all([
        activate(game.id, first.id),
        activate(game.id, second.id),
      ]);

      expect(responses.map((response) => response.statusCode)).toEqual([200, 200]);
      const audits = await activationAudits(game.id);
      expect(audits).toHaveLength(2);
      const [earlier, later] = audits.map((entry) => entry.details);
      // The second waited for the first: it saw the first's result as the previous build.
      expect(Reflect.get(Object(later), 'fromBuildId')).toBe(
        Reflect.get(Object(earlier), 'toBuildId'),
      );
      expect(Reflect.get(Object(earlier), 'fromBuildId')).toBeNull();
      expect((await gameRow(game.id)).activeBuildId).toBe(Reflect.get(Object(later), 'toBuildId'));
    }
  });

  it("serves the new build's pages at once on the game host, and no longer the old one", async () => {
    const game = await createGame();
    const first = await createBuild(game.id, 1);
    const second = await createBuild(game.id, 2);
    await activated(game.id, first.id);
    await database.client.game.update({
      where: { id: game.id },
      data: { status: 'PUBLISHED', publishedAt: new Date() },
    });
    const checkPage = async (buildId: string) =>
      (
        await testApp.app.inject({
          method: 'GET',
          url: '/internal/game-origin-check',
          headers: {
            'x-internal-secret': TEST_INTERNAL_SECRET,
            'x-zappyo-host': `${game.gameKey}.${DOMAIN}`,
            'x-zappyo-game-key': game.gameKey,
            'x-zappyo-build-id': buildId,
            'x-zappyo-file-path': 'index.html',
          },
        })
      ).statusCode;
    // The answer for the first build is now cached for 10 seconds.
    expect(await checkPage(first.id)).toBe(204);

    await activated(game.id, second.id);

    expect(await checkPage(second.id)).toBe(204);
    expect(await checkPage(first.id)).toBe(403);
  });

  it('needs builds.activate', async () => {
    const game = await createGame();
    const build = await createBuild(game.id, 1);
    const editor = await loginAsAdmin(database.client, {
      permissions: ['games.view', 'builds.upload'],
    });
    const activator = await loginAsAdmin(database.client, { permissions: ['builds.activate'] });

    expect((await activate(game.id, build.id, editor)).statusCode).toBe(403);
    expect((await activate(game.id, build.id, activator)).statusCode).toBe(200);
  });
});
