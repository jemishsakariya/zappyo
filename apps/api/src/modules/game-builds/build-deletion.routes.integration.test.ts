/**
 * P2-BE-23: deleting a build, the retention purge, the stuck-build sweep and the header rewrite queued by a
 * runtime configuration save, against a real database and Redis. The files themselves are deleted by the
 * worker's `delete-build-files` (tested in the worker); here the rules, the audit entries and the jobs.
 */
import { randomBytes } from 'node:crypto';

import {
  ActivateBuildResultSchema,
  AdminBuildSchema,
  dataOf,
  ErrorBodySchema,
  PurgedBuildsSchema,
  RequeuedBuildsSchema,
  RuntimeConfigSchema,
  SUPER_ADMIN_ROLE_KEY,
  type BuildStatus,
} from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { buildTestApp, TEST_INTERNAL_SECRET, type TestApp } from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import { useTestRedis } from '#test/helpers/test-redis.js';

import { INTERNAL_SECRET_HEADER } from '../../common/http/internal-caller.js';

const database = useTestDatabase();
const redis = useTestRedis();
const STORAGE_ENV = inject('storageEnv');

const UNKNOWN_ID = '0190f0f0-0000-7000-8000-00000000000a';
const DAY_MS = 24 * 60 * 60 * 1000;
const PurgedBody = dataOf(PurgedBuildsSchema);
const RequeuedBody = dataOf(RequeuedBuildsSchema);
const ConfigBody = dataOf(RuntimeConfigSchema);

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
  return randomBytes(6).toString('hex');
}

function errorOf(response: { json: () => unknown }) {
  return ErrorBodySchema.parse(response.json()).error;
}

async function createGame(data: { deletedAt?: Date } = {}) {
  return database.client.game.create({
    data: {
      gameKey: `g${unique()}`,
      slug: `game-${unique()}`,
      title: 'Build deletion',
      integrationMethod: 'ZIP_UPLOAD',
      ...data,
    },
  });
}

interface BuildOptions {
  status?: BuildStatus;
  createdAt?: Date;
  filesDeletedAt?: Date;
}

async function createBuild(gameId: string, versionNumber: number, options: BuildOptions = {}) {
  return database.client.gameBuild.create({
    data: {
      gameId,
      versionNumber,
      status: options.status ?? 'READY',
      storagePrefix: 'games/unused/',
      entryPoint: 'index.html',
      ...(options.createdAt === undefined ? {} : { createdAt: options.createdAt }),
      ...(options.filesDeletedAt === undefined ? {} : { filesDeletedAt: options.filesDeletedAt }),
      uploadedByAdminId: admin.adminUserId,
    },
  });
}

async function makeActive(gameId: string, buildId: string) {
  await database.client.game.update({ where: { id: gameId }, data: { activeBuildId: buildId } });
}

function buildUrl(gameId: string, buildId: string, action = ''): string {
  return `/v1/admin/games/${gameId}/builds/${buildId}${action}`;
}

function remove(gameId: string, buildId: string, actor = admin, app = testApp) {
  return app.app.inject({
    method: 'DELETE',
    url: buildUrl(gameId, buildId),
    cookies: actor.cookies,
    headers: actor.writeHeaders,
  });
}

function post(url: string, actor = admin) {
  return testApp.app.inject({
    method: 'POST',
    url,
    cookies: actor.cookies,
    headers: actor.writeHeaders,
  });
}

function internal(path: string, secret: string | null = TEST_INTERNAL_SECRET) {
  return testApp.app.inject({
    method: 'POST',
    url: path,
    headers: secret === null ? {} : { [INTERNAL_SECRET_HEADER]: secret },
  });
}

async function filesDeletedAtOf(buildId: string) {
  return (await database.client.gameBuild.findUniqueOrThrow({ where: { id: buildId } }))
    .filesDeletedAt;
}

async function deletionAudits(buildId: string) {
  return database.client.auditLog.findMany({
    where: { action: 'game_builds.deleted', entityId: buildId },
  });
}

/** The builds among `ids` that the purge picked and then kept, as its log says. */
function keptByThePurge(ids: readonly string[]) {
  return testApp.logLines.filter(
    (line) =>
      line.msg === 'build kept by the purge' &&
      typeof line.buildId === 'string' &&
      ids.includes(line.buildId),
  );
}

function jobsSince(start: number, name: string) {
  return testApp.jobs.slice(start).filter((job) => job.name === name);
}

function buildIdOf(job: { payload: unknown }): unknown {
  return typeof job.payload === 'object' && job.payload !== null
    ? Reflect.get(job.payload, 'buildId')
    : undefined;
}

describe('DELETE …/builds/{buildId}', () => {
  it('marks an inactive build deleted, keeps its row, audits it and queues the file delete', async () => {
    const game = await createGame();
    const live = await createBuild(game.id, 2);
    await makeActive(game.id, live.id);
    const old = await createBuild(game.id, 1);
    const before = testApp.jobs.length;

    const response = await remove(game.id, old.id);
    expect(response.statusCode, response.body).toBe(204);
    expect(response.body).toBe('');

    expect(await filesDeletedAtOf(old.id)).toBeInstanceOf(Date);
    expect(await filesDeletedAtOf(live.id)).toBeNull();
    expect(jobsSince(before, 'delete-build-files')).toEqual([
      { name: 'delete-build-files', payload: { buildId: old.id }, replaceFinished: true },
    ]);
    const [entry] = await deletionAudits(old.id);
    expect(entry).toMatchObject({
      adminUserId: admin.adminUserId,
      entityType: 'game_build',
      summary: 'Deleted version 1',
      details: { gameId: game.id, versionNumber: 1, status: 'READY', reason: 'admin' },
    });

    // The version stays in the history, marked deleted; preview and activate refuse it.
    const read = await testApp.app.inject({
      method: 'GET',
      url: buildUrl(game.id, old.id),
      cookies: admin.cookies,
    });
    expect(read.statusCode).toBe(200);
    expect(dataOf(AdminBuildSchema).parse(read.json()).data.filesDeletedAt).not.toBeNull();
    expect((await post(buildUrl(game.id, old.id, '/preview-token'))).statusCode).toBe(409);
    expect((await post(buildUrl(game.id, old.id, '/activate'))).statusCode).toBe(409);
  });

  it('deletes failed and rejected builds too', async () => {
    const game = await createGame();
    for (const [index, status] of (['FAILED', 'REJECTED'] as const).entries()) {
      const build = await createBuild(game.id, index + 1, { status });
      expect((await remove(game.id, build.id)).statusCode).toBe(204);
      expect(await filesDeletedAtOf(build.id)).toBeInstanceOf(Date);
    }
  });

  it('never deletes the live build', async () => {
    const game = await createGame();
    const live = await createBuild(game.id, 1);
    await makeActive(game.id, live.id);
    const before = testApp.jobs.length;

    const response = await remove(game.id, live.id);
    expect(response.statusCode).toBe(409);
    expect(errorOf(response)).toMatchObject({
      code: 'INVALID_STATE_TRANSITION',
      message: 'The live build cannot be deleted. Make another version live first.',
    });
    expect(await filesDeletedAtOf(live.id)).toBeNull();
    expect(jobsSince(before, 'delete-build-files')).toEqual([]);
    expect(await deletionAudits(live.id)).toEqual([]);
  });

  it('refuses a build that is waiting or being processed', async () => {
    const game = await createGame();
    for (const [index, status] of (['QUEUED', 'SCANNING', 'PROCESSING'] as const).entries()) {
      const build = await createBuild(game.id, index + 1, { status });
      const response = await remove(game.id, build.id);
      expect(response.statusCode, status).toBe(409);
      expect(errorOf(response).message).toMatch(/cancel it first/iu);
      expect(await filesDeletedAtOf(build.id)).toBeNull();
    }
  });

  it('answers 404 for an unknown game, an unknown build, or a build of another game', async () => {
    const game = await createGame();
    const other = await createGame();
    const build = await createBuild(game.id, 1);

    expect((await remove(UNKNOWN_ID, build.id)).statusCode).toBe(404);
    expect((await remove(game.id, UNKNOWN_ID)).statusCode).toBe(404);
    expect((await remove(other.id, build.id)).statusCode).toBe(404);
    expect(await filesDeletedAtOf(build.id)).toBeNull();
  });

  it('deleting again only queues the job again, with no second audit entry', async () => {
    const game = await createGame();
    const build = await createBuild(game.id, 1);
    expect((await remove(game.id, build.id)).statusCode).toBe(204);
    const first = await filesDeletedAtOf(build.id);
    const before = testApp.jobs.length;

    expect((await remove(game.id, build.id)).statusCode).toBe(204);
    expect(await filesDeletedAtOf(build.id)).toEqual(first);
    expect(jobsSince(before, 'delete-build-files')).toHaveLength(1);
    expect(await deletionAudits(build.id)).toHaveLength(1);
  });

  it('needs builds.delete, and a role without it changes nothing', async () => {
    const game = await createGame();
    const build = await createBuild(game.id, 1);
    const viewer = await loginAsAdmin(database.client, { roleKeys: ['content-manager'] });

    expect((await remove(game.id, build.id, viewer)).statusCode).toBe(403);
    expect(await filesDeletedAtOf(build.id)).toBeNull();

    const manager = await loginAsAdmin(database.client, { roleKeys: ['game-manager'] });
    expect((await remove(game.id, build.id, manager)).statusCode).toBe(204);
  });

  it('answers 503 when the job cannot be queued; the build stays deleted and a retry queues it', async () => {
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
      const build = await createBuild(game.id, 1);
      expect((await remove(game.id, build.id, admin, failingApp)).statusCode).toBe(503);
      expect(await filesDeletedAtOf(build.id)).toBeInstanceOf(Date);

      const before = testApp.jobs.length;
      expect((await remove(game.id, build.id)).statusCode).toBe(204);
      expect(jobsSince(before, 'delete-build-files')).toHaveLength(1);
    } finally {
      await failingApp.close();
    }
  });

  it('refuses to retry a failed build once it is deleted', async () => {
    const game = await createGame();
    const build = await createBuild(game.id, 1, { status: 'FAILED', filesDeletedAt: new Date() });

    const response = await post(buildUrl(game.id, build.id, '/retry'));
    expect(response.statusCode).toBe(409);
    expect(errorOf(response).message).toMatch(/was deleted/u);
    expect(
      (await database.client.gameBuild.findUniqueOrThrow({ where: { id: build.id } })).status,
    ).toBe('FAILED');
  });
});

describe('delete and activate under the game lock', () => {
  it('activate after delete is refused', async () => {
    const game = await createGame();
    const build = await createBuild(game.id, 1);
    expect((await remove(game.id, build.id)).statusCode).toBe(204);
    expect((await post(buildUrl(game.id, build.id, '/activate'))).statusCode).toBe(409);
    expect(
      (await database.client.game.findUniqueOrThrow({ where: { id: game.id } })).activeBuildId,
    ).toBeNull();
  });

  it('delete after activate is refused', async () => {
    const game = await createGame();
    const build = await createBuild(game.id, 1);
    const activated = await post(buildUrl(game.id, build.id, '/activate'));
    expect(activated.statusCode, activated.body).toBe(200);
    expect(dataOf(ActivateBuildResultSchema).parse(activated.json()).data.activeBuildId).toBe(
      build.id,
    );
    expect((await remove(game.id, build.id)).statusCode).toBe(409);
    expect(await filesDeletedAtOf(build.id)).toBeNull();
  });

  it('at the same time, exactly one wins and the game never points at deleted files', async () => {
    for (let round = 0; round < 5; round += 1) {
      const game = await createGame();
      const build = await createBuild(game.id, 1);
      const [deleted, activated] = await Promise.all([
        remove(game.id, build.id),
        post(buildUrl(game.id, build.id, '/activate')),
      ]);
      expect(['204/409', '409/200']).toContain(
        `${String(deleted.statusCode)}/${String(activated.statusCode)}`,
      );

      const row = await database.client.game.findUniqueOrThrow({ where: { id: game.id } });
      const filesDeletedAt = await filesDeletedAtOf(build.id);
      if (activated.statusCode === 200) {
        expect(row.activeBuildId).toBe(build.id);
        expect(filesDeletedAt).toBeNull();
      } else {
        expect(row.activeBuildId).toBeNull();
        expect(filesDeletedAt).toBeInstanceOf(Date);
      }
    }
  });
});

describe('the retention purge (internal route)', () => {
  it('answers only callers with the internal secret', async () => {
    for (const path of ['/internal/purge-inactive-builds', '/internal/requeue-stuck-builds']) {
      expect((await internal(path, null)).statusCode, path).toBe(403);
      expect((await internal(path, 'wrong-secret-wrong-secret-wrong')).statusCode, path).toBe(403);
    }
  });

  it('keeps the live build and the newest five inactive ready builds older than 7 days', async () => {
    const game = await createGame();
    const old = new Date(Date.now() - 30 * DAY_MS);
    const builds = [];
    for (let version = 1; version <= 8; version += 1) {
      builds.push(await createBuild(game.id, version, { createdAt: old }));
    }
    const failed = await createBuild(game.id, 9, { status: 'FAILED', createdAt: old });
    // Version 7 is live: it is never purged and does not count as one of the five kept, so the five
    // kept are versions 8, 6, 5, 4 and 3.
    await makeActive(game.id, builds[6]?.id ?? '');
    const before = testApp.jobs.length;

    const response = await internal('/internal/purge-inactive-builds');
    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const { deleted } = PurgedBody.parse(response.json()).data;

    const expected = [builds[0]?.id, builds[1]?.id];
    expect(deleted).toEqual(expect.arrayContaining(expected));
    const rows = await database.client.gameBuild.findMany({
      where: { gameId: game.id },
      orderBy: { versionNumber: 'asc' },
    });
    expect(
      rows.filter((row) => row.filesDeletedAt !== null).map((row) => row.versionNumber),
    ).toEqual([1, 2]);
    expect(rows.find((row) => row.id === failed.id)?.filesDeletedAt).toBeNull();
    expect(
      jobsSince(before, 'delete-build-files')
        .map(buildIdOf)
        .filter((id) => expected.includes(typeof id === 'string' ? id : undefined)),
    ).toHaveLength(2);
    const [entry] = await deletionAudits(builds[0]?.id ?? '');
    expect(entry).toMatchObject({
      adminUserId: null,
      summary: 'Deleted the files of version 1 (retention)',
      details: { reason: 'retention' },
    });

    // A second run finds nothing more of this game.
    const again = PurgedBody.parse((await internal('/internal/purge-inactive-builds')).json()).data;
    expect(again.deleted.filter((id) => rows.some((row) => row.id === id))).toEqual([]);
  });

  it('does not count builds whose files are already deleted among the five kept', async () => {
    const game = await createGame();
    const old = new Date(Date.now() - 30 * DAY_MS);
    for (let version = 1; version <= 6; version += 1) {
      await createBuild(game.id, version, { createdAt: old });
    }
    await createBuild(game.id, 7, { createdAt: old, filesDeletedAt: old });

    expect((await internal('/internal/purge-inactive-builds')).statusCode).toBe(200);
    const rows = await database.client.gameBuild.findMany({
      where: { gameId: game.id, filesDeletedAt: { not: null } },
      orderBy: { versionNumber: 'asc' },
    });
    expect(rows.map((row) => row.versionNumber)).toEqual([1, 7]);
  });

  it('queues the file delete again for builds deleted in the last two days only', async () => {
    const game = await createGame();
    const recent = await createBuild(game.id, 1, {
      filesDeletedAt: new Date(Date.now() - DAY_MS),
    });
    const older = await createBuild(game.id, 2, {
      filesDeletedAt: new Date(Date.now() - 3 * DAY_MS),
    });
    const before = testApp.jobs.length;

    expect((await internal('/internal/purge-inactive-builds')).statusCode).toBe(200);
    const queued = jobsSince(before, 'delete-build-files').map(buildIdOf);
    expect(queued).toContain(recent.id);
    expect(queued).not.toContain(older.id);
  });

  it('leaves recent builds and games in the bin alone', async () => {
    const recentGame = await createGame();
    const binned = await createGame({ deletedAt: new Date() });
    const old = new Date(Date.now() - 30 * DAY_MS);
    const ids: string[] = [];
    for (let version = 1; version <= 7; version += 1) {
      ids.push((await createBuild(recentGame.id, version, { createdAt: new Date() })).id);
      ids.push((await createBuild(binned.id, version, { createdAt: old })).id);
    }

    const { deleted } = PurgedBody.parse(
      (await internal('/internal/purge-inactive-builds')).json(),
    ).data;
    expect(deleted.filter((id) => ids.includes(id))).toEqual([]);
    // They are not even picked: the query leaves them out, not only the delete's own checks.
    expect(keptByThePurge(ids)).toEqual([]);
  });
});

describe('the stuck-build sweep (internal route)', () => {
  it('queues process-build again for a build QUEUED for more than 5 minutes', async () => {
    const game = await createGame();
    const stuck = await createBuild(game.id, 1, { status: 'QUEUED' });
    const fresh = await createBuild(game.id, 2, { status: 'QUEUED' });
    const processing = await createBuild(game.id, 3, { status: 'PROCESSING' });
    await database.client.$executeRaw`
      UPDATE game_builds SET updated_at = now() - interval '10 minutes'
      WHERE id IN (${stuck.id}::uuid, ${processing.id}::uuid)`;
    const before = testApp.jobs.length;

    const response = await internal('/internal/requeue-stuck-builds');
    expect(response.statusCode, response.body).toBe(200);
    const { requeued } = RequeuedBody.parse(response.json()).data;
    expect(requeued).toContain(stuck.id);
    expect(requeued).not.toContain(fresh.id);
    expect(requeued).not.toContain(processing.id);
    expect(jobsSince(before, 'process-build').filter((job) => buildIdOf(job) === stuck.id)).toEqual(
      [{ name: 'process-build', payload: { buildId: stuck.id }, replaceFinished: true }],
    );
  });

  it('gives a build left scanning or processing for 90 minutes its job again, keeping a finished one', async () => {
    const game = await createGame();
    const scanning = await createBuild(game.id, 1, { status: 'SCANNING' });
    const processing = await createBuild(game.id, 2, { status: 'PROCESSING' });
    const running = await createBuild(game.id, 3, { status: 'PROCESSING' });
    const ready = await createBuild(game.id, 4, { status: 'READY' });
    await database.client.$executeRaw`
      UPDATE game_builds SET updated_at = now() - interval '2 hours'
      WHERE id IN (${scanning.id}::uuid, ${processing.id}::uuid, ${ready.id}::uuid)`;
    await database.client.$executeRaw`
      UPDATE game_builds SET updated_at = now() - interval '30 minutes' WHERE id = ${running.id}::uuid`;
    const before = testApp.jobs.length;

    const response = await internal('/internal/requeue-stuck-builds');
    expect(response.statusCode, response.body).toBe(200);
    const { requeued } = RequeuedBody.parse(response.json()).data;
    expect(requeued).toEqual(expect.arrayContaining([scanning.id, processing.id]));
    expect(requeued).not.toContain(running.id);
    expect(requeued).not.toContain(ready.id);
    const stuckIds: unknown[] = [scanning.id, processing.id];
    const added = jobsSince(before, 'process-build').filter((job) =>
      stuckIds.includes(buildIdOf(job)),
    );
    expect(added).toEqual(
      expect.arrayContaining([
        { name: 'process-build', payload: { buildId: scanning.id } },
        { name: 'process-build', payload: { buildId: processing.id } },
      ]),
    );
    expect(added).toHaveLength(2);
  });
});

describe('saving the runtime configuration', () => {
  it('queues apply-build-headers for every build with files, and none for the others', async () => {
    const game = await createGame();
    const ready = await createBuild(game.id, 1);
    const queued = await createBuild(game.id, 2, { status: 'QUEUED' });
    const failed = await createBuild(game.id, 3, { status: 'FAILED' });
    const deleted = await createBuild(game.id, 4, { filesDeletedAt: new Date() });
    const url = `/v1/admin/games/${game.id}/runtime-config`;
    const current = ConfigBody.parse(
      (await testApp.app.inject({ method: 'GET', url, cookies: admin.cookies })).json(),
    ).data;
    const before = testApp.jobs.length;

    const response = await testApp.app.inject({
      method: 'PUT',
      url,
      cookies: admin.cookies,
      headers: admin.writeHeaders,
      payload: { ...current, isCrossOriginIsolated: true },
    });
    expect(response.statusCode, response.body).toBe(200);

    const queuedFor = jobsSince(before, 'apply-build-headers').map(buildIdOf);
    expect(queuedFor.sort()).toEqual([ready.id, queued.id].sort());
    expect(queuedFor).not.toContain(failed.id);
    expect(queuedFor).not.toContain(deleted.id);
    expect(
      jobsSince(before, 'apply-build-headers').every((job) => job.replaceFinished === true),
    ).toBe(true);
  });
});
