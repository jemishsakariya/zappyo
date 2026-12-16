/**
 * P2-BE-18: the build routes against a real database and the local Garage. Builds are made the way the
 * upload `complete` and the worker leave them; every test makes its own game.
 */
import { randomBytes } from 'node:crypto';

import { createStorage, parseStorageConfig, storageKeys, type Storage } from '@zappyo/storage';
import {
  AdminBuildSchema,
  AdminBuildSummarySchema,
  dataOf,
  ErrorBodySchema,
  listOf,
  SUPER_ADMIN_ROLE_KEY,
  type BuildStatus,
} from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');

const UNKNOWN_ID = '0190f0f0-0000-7000-8000-00000000000a';
const BuildBody = dataOf(AdminBuildSchema);
const ListBody = listOf(AdminBuildSummarySchema);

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

function send(
  actor: SignedInAdmin,
  method: 'GET' | 'POST' | 'PATCH',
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

function errorOf(response: { json: () => unknown }) {
  return ErrorBodySchema.parse(response.json()).error;
}

async function createGame() {
  return database.client.game.create({
    data: {
      gameKey: `g${unique()}`,
      slug: `game-${unique()}`,
      title: 'Build routes',
      integrationMethod: 'ZIP_UPLOAD',
    },
  });
}

interface BuildOptions {
  status: BuildStatus;
  versionNumber?: number;
  /** Put the upload in quarantine (default true). */
  keepUpload?: boolean;
  data?: Parameters<typeof database.client.gameBuild.update>[0]['data'];
}

/** A build with its finished ZIP upload session, in the given status. */
async function createBuild(gameId: string, options: BuildOptions) {
  const session = await database.client.uploadSession.create({
    data: {
      purpose: 'GAME_BUILD',
      kind: 'ZIP',
      status: 'COMPLETED',
      gameId,
      storageKey: '',
      fileName: 'game.zip',
      declaredSizeBytes: 3n,
      createdByAdminId: admin.adminUserId,
      expiresAt: new Date(Date.now() + 3_600_000),
      completedAt: new Date(),
    },
  });
  if (options.keepUpload !== false) {
    await storage.putObject('quarantine', storageKeys.uploadArchive(session.id), 'zip', {
      contentType: 'application/zip',
    });
  }
  const build = await database.client.gameBuild.create({
    data: {
      gameId,
      versionNumber: options.versionNumber ?? 1,
      status: options.status,
      uploadSessionId: session.id,
      storagePrefix: 'games/unused/',
      uploadedByAdminId: admin.adminUserId,
    },
  });
  if (options.data !== undefined) {
    return database.client.gameBuild.update({ where: { id: build.id }, data: options.data });
  }
  return build;
}

function buildUrl(gameId: string, buildId: string, action = ''): string {
  return `/v1/admin/games/${gameId}/builds/${buildId}${action}`;
}

describe('reading builds', () => {
  it('lists builds newest version first, with the active one marked', async () => {
    const game = await createGame();
    const first = await createBuild(game.id, { status: 'READY', versionNumber: 1 });
    const second = await createBuild(game.id, { status: 'FAILED', versionNumber: 2 });
    await database.client.game.update({
      where: { id: game.id },
      data: { activeBuildId: first.id },
    });

    const response = await send(admin, 'GET', `/v1/admin/games/${game.id}/builds?pageSize=10`);
    expect(response.statusCode, response.body).toBe(200);
    const body = ListBody.parse(response.json());
    expect(body.data.map((build) => [build.id, build.isActive])).toEqual([
      [second.id, false],
      [first.id, true],
    ]);
    expect(body.meta.total).toBe(2);
    expect(body.data[0]?.uploadedBy?.id).toBe(admin.adminUserId);
  });

  it('shows one build with its stage, scan result, detection and log', async () => {
    const game = await createGame();
    const build = await createBuild(game.id, {
      status: 'FAILED',
      data: {
        processingStage: 'DETECT',
        progressPercent: 55,
        errorCode: 'ENTRY_POINT_NOT_FOUND',
        errorMessage: 'No index.html.',
        totalSizeBytes: 1234n,
        detectionDetails: {
          gameType: 'HTML5',
          confidence: 0,
          evidence: [],
          entryPointCandidates: ['a.html', 'b.html'],
        },
        scanResult: {
          malware: { status: 'CLEAN', signature: null, path: null },
          forbiddenFiles: [],
          unknownFileTypes: [],
          findings: [],
          skippedFiles: ['.DS_Store'],
        },
        processingLog: [{ stage: 'DOWNLOAD', at: new Date().toISOString(), message: 'Copied.' }],
      },
    });
    const response = await send(admin, 'GET', buildUrl(game.id, build.id));
    expect(response.statusCode, response.body).toBe(200);
    const { data } = BuildBody.parse(response.json());
    expect(data).toMatchObject({
      status: 'FAILED',
      processingStage: 'DETECT',
      progressPercent: 55,
      errorCode: 'ENTRY_POINT_NOT_FOUND',
      totalSizeBytes: 1234,
      isActive: false,
      detectionDetails: { entryPointCandidates: ['a.html', 'b.html'] },
      scanResult: { skippedFiles: ['.DS_Store'] },
    });
    expect(data.processingLog).toHaveLength(1);
  });

  it('shows JSON it cannot read as empty instead of failing', async () => {
    const game = await createGame();
    const build = await createBuild(game.id, {
      status: 'FAILED',
      data: {
        errorCode: 'SOMETHING_OLD',
        detectionDetails: { old: true },
        scanResult: { old: true },
        processingLog: { old: true },
      },
    });
    const { data } = BuildBody.parse(
      (await send(admin, 'GET', buildUrl(game.id, build.id))).json(),
    );
    expect(data).toMatchObject({
      errorCode: null,
      detectionDetails: null,
      scanResult: null,
      processingLog: [],
    });
  });

  it('answers 404 for an unknown game, a game in the bin, or a build of another game', async () => {
    const game = await createGame();
    const other = await createGame();
    const build = await createBuild(other.id, { status: 'READY' });
    expect((await send(admin, 'GET', buildUrl(game.id, build.id))).statusCode).toBe(404);
    expect((await send(admin, 'GET', `/v1/admin/games/${UNKNOWN_ID}/builds`)).statusCode).toBe(404);
    await database.client.game.update({ where: { id: other.id }, data: { deletedAt: new Date() } });
    expect((await send(admin, 'GET', buildUrl(other.id, build.id))).statusCode).toBe(404);
  });
});

describe('changing a build', () => {
  it('changes the entry point of a failed build, and refuses a stale change', async () => {
    const game = await createGame();
    const build = await createBuild(game.id, { status: 'FAILED' });
    const response = await send(admin, 'PATCH', buildUrl(game.id, build.id), {
      entryPoint: 'menu.html',
      versionNote: 'Menu first',
      updatedAt: build.updatedAt.toISOString(),
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(BuildBody.parse(response.json()).data).toMatchObject({
      entryPoint: 'menu.html',
      versionNote: 'Menu first',
    });
    const audit = await database.client.auditLog.findFirst({
      where: { action: 'game_builds.updated', entityId: build.id },
    });
    expect(audit?.adminUserId).toBe(admin.adminUserId);

    const stale = await send(admin, 'PATCH', buildUrl(game.id, build.id), {
      versionNote: 'Again',
      updatedAt: build.updatedAt.toISOString(),
    });
    expect(stale.statusCode).toBe(409);
    expect(errorOf(stale).code).toBe('STALE_UPDATE');
  });

  it('refuses a new entry point for a build that is being processed or done', async () => {
    const game = await createGame();
    for (const status of ['PROCESSING', 'READY', 'REJECTED'] as const) {
      const build = await createBuild(game.id, {
        status,
        versionNumber: ['PROCESSING', 'READY', 'REJECTED'].indexOf(status) + 1,
      });
      const response = await send(admin, 'PATCH', buildUrl(game.id, build.id), {
        entryPoint: 'menu.html',
        updatedAt: build.updatedAt.toISOString(),
      });
      expect(response.statusCode).toBe(409);
      expect(errorOf(response).code).toBe('INVALID_STATE_TRANSITION');
    }
  });

  it('changes the engine of the active ready build, and the game follows', async () => {
    const game = await createGame();
    const build = await createBuild(game.id, {
      status: 'READY',
      data: { detectedGameType: 'HTML5' },
    });
    await database.client.game.update({
      where: { id: game.id },
      data: { activeBuildId: build.id, gameType: 'HTML5' },
    });
    const response = await send(admin, 'PATCH', buildUrl(game.id, build.id), {
      gameTypeOverride: 'PHASER',
      updatedAt: build.updatedAt.toISOString(),
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(
      (await database.client.game.findUniqueOrThrow({ where: { id: game.id } })).gameType,
    ).toBe('PHASER');

    const cleared = BuildBody.parse(response.json()).data;
    await send(admin, 'PATCH', buildUrl(game.id, build.id), {
      gameTypeOverride: null,
      updatedAt: cleared.updatedAt,
    });
    expect(
      (await database.client.game.findUniqueOrThrow({ where: { id: game.id } })).gameType,
    ).toBe('HTML5');
  });

  it('leaves the game alone when the build is not the active one', async () => {
    const game = await createGame();
    const build = await createBuild(game.id, { status: 'READY' });
    const response = await send(admin, 'PATCH', buildUrl(game.id, build.id), {
      gameTypeOverride: 'PHASER',
      updatedAt: build.updatedAt.toISOString(),
    });
    expect(response.statusCode).toBe(200);
    expect(
      (await database.client.game.findUniqueOrThrow({ where: { id: game.id } })).gameType,
    ).toBeNull();
  });

  it('refuses a new engine while the build is processed', async () => {
    const game = await createGame();
    const build = await createBuild(game.id, { status: 'SCANNING' });
    const response = await send(admin, 'PATCH', buildUrl(game.id, build.id), {
      gameTypeOverride: 'PHASER',
      updatedAt: build.updatedAt.toISOString(),
    });
    expect(response.statusCode).toBe(409);
  });
});

describe('retrying a build', () => {
  it('queues a failed build again with its override, replacing the finished job', async () => {
    const game = await createGame();
    const build = await createBuild(game.id, {
      status: 'FAILED',
      data: {
        processingStage: 'DETECT',
        progressPercent: 55,
        errorCode: 'ENTRY_POINT_NOT_FOUND',
        errorMessage: 'No index.html.',
        isCancelRequested: true,
      },
    });
    const patched = await send(admin, 'PATCH', buildUrl(game.id, build.id), {
      entryPoint: 'game.html',
      updatedAt: build.updatedAt.toISOString(),
    });
    expect(patched.statusCode).toBe(200);
    const queuedBefore = testApp.jobs.length;

    const response = await send(admin, 'POST', buildUrl(game.id, build.id, '/retry'));
    expect(response.statusCode, response.body).toBe(200);
    expect(BuildBody.parse(response.json()).data).toMatchObject({
      status: 'QUEUED',
      processingStage: null,
      progressPercent: 0,
      errorCode: null,
      errorMessage: null,
      isCancelRequested: false,
      entryPoint: 'game.html',
    });
    expect(testApp.jobs.slice(queuedBefore)).toEqual([
      { name: 'process-build', payload: { buildId: build.id }, replaceFinished: true },
    ]);
    expect(
      await database.client.auditLog.count({
        where: { action: 'game_builds.retried', entityId: build.id },
      }),
    ).toBe(1);
  });

  it('refuses a rejected build, a build that did not fail, and a build whose upload is gone', async () => {
    const game = await createGame();
    const rejected = await createBuild(game.id, { status: 'REJECTED', versionNumber: 1 });
    const refusal = await send(admin, 'POST', buildUrl(game.id, rejected.id, '/retry'));
    expect(refusal.statusCode).toBe(409);
    expect(errorOf(refusal)).toMatchObject({ code: 'INVALID_STATE_TRANSITION' });
    expect(errorOf(refusal).message).toMatch(/final/u);

    for (const [index, status] of (['QUEUED', 'PROCESSING', 'READY'] as const).entries()) {
      const build = await createBuild(game.id, { status, versionNumber: index + 2 });
      const response = await send(admin, 'POST', buildUrl(game.id, build.id, '/retry'));
      expect(response.statusCode).toBe(409);
      expect(errorOf(response)).toMatchObject({
        code: 'INVALID_STATE_TRANSITION',
        message: 'Only a failed build can be retried.',
      });
    }

    const gone = await createBuild(game.id, {
      status: 'FAILED',
      versionNumber: 9,
      keepUpload: false,
    });
    const response = await send(admin, 'POST', buildUrl(game.id, gone.id, '/retry'));
    expect(response.statusCode).toBe(409);
    expect(errorOf(response).message).toMatch(/upload it again/iu);
    expect(
      (await database.client.gameBuild.findUniqueOrThrow({ where: { id: gone.id } })).status,
    ).toBe('FAILED');
  });

  it('keeps the retry when the job cannot be added; the build waits QUEUED', async () => {
    const failingApp = await buildTestApp({
      database: database.client,
      redis,
      environment: STORAGE_ENV,
      jobs: {
        enqueue: () => Promise.reject(new Error('Redis is down')),
        close: () => Promise.resolve(),
      },
    });
    try {
      const game = await createGame();
      const build = await createBuild(game.id, { status: 'FAILED' });
      const response = await failingApp.app.inject({
        method: 'POST',
        url: buildUrl(game.id, build.id, '/retry'),
        cookies: admin.cookies,
        headers: admin.writeHeaders,
      });
      expect(response.statusCode).toBe(200);
      expect(BuildBody.parse(response.json()).data.status).toBe('QUEUED');
    } finally {
      await failingApp.close();
    }
  });
});

describe('cancelling a build', () => {
  it('ends a queued build FAILED / CANCELLED at once', async () => {
    const game = await createGame();
    const build = await createBuild(game.id, { status: 'QUEUED' });
    const response = await send(admin, 'POST', buildUrl(game.id, build.id, '/cancel'));
    expect(response.statusCode, response.body).toBe(200);
    expect(BuildBody.parse(response.json()).data).toMatchObject({
      status: 'FAILED',
      errorCode: 'CANCELLED',
      isCancelRequested: true,
    });
    expect(
      await database.client.auditLog.count({
        where: { action: 'game_builds.cancelled', entityId: build.id },
      }),
    ).toBe(1);
  });

  it('asks the worker to stop a build it is processing', async () => {
    const game = await createGame();
    for (const [index, status] of (['SCANNING', 'PROCESSING'] as const).entries()) {
      const build = await createBuild(game.id, { status, versionNumber: index + 1 });
      const response = await send(admin, 'POST', buildUrl(game.id, build.id, '/cancel'));
      expect(response.statusCode).toBe(200);
      expect(BuildBody.parse(response.json()).data).toMatchObject({
        status,
        isCancelRequested: true,
      });
    }
  });

  it('refuses a build that has already ended', async () => {
    const game = await createGame();
    for (const [index, status] of (['READY', 'FAILED', 'REJECTED'] as const).entries()) {
      const build = await createBuild(game.id, { status, versionNumber: index + 1 });
      const response = await send(admin, 'POST', buildUrl(game.id, build.id, '/cancel'));
      expect(response.statusCode).toBe(409);
      expect(errorOf(response).code).toBe('INVALID_STATE_TRANSITION');
    }
  });
});

describe('permissions', () => {
  it('lets games.view read but not change, and refuses an admin without it', async () => {
    const game = await createGame();
    const build = await createBuild(game.id, { status: 'FAILED' });
    const viewer = await loginAsAdmin(database.client, { permissions: ['games.view'] });
    expect((await send(viewer, 'GET', buildUrl(game.id, build.id))).statusCode).toBe(200);
    expect((await send(viewer, 'GET', `/v1/admin/games/${game.id}/builds`)).statusCode).toBe(200);
    for (const action of ['/retry', '/cancel']) {
      expect((await send(viewer, 'POST', buildUrl(game.id, build.id, action))).statusCode).toBe(
        403,
      );
    }
    const patch = await send(viewer, 'PATCH', buildUrl(game.id, build.id), {
      versionNote: 'x',
      updatedAt: build.updatedAt.toISOString(),
    });
    expect(patch.statusCode).toBe(403);

    const outsider = await loginAsAdmin(database.client, { permissions: ['media.manage'] });
    expect((await send(outsider, 'GET', buildUrl(game.id, build.id))).statusCode).toBe(403);
  });

  it('lets builds.upload retry with games.view', async () => {
    const game = await createGame();
    const build = await createBuild(game.id, { status: 'FAILED' });
    const uploader = await loginAsAdmin(database.client, {
      permissions: ['games.view', 'builds.upload'],
    });
    expect((await send(uploader, 'POST', buildUrl(game.id, build.id, '/retry'))).statusCode).toBe(
      200,
    );
  });
});
