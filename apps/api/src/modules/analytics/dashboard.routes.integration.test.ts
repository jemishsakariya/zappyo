/**
 * P2-BE-25: the dashboard numbers against a real database. Each test file has its own database, so the
 * counts are exact: the file seeds every case once and checks the totals.
 */
import { randomBytes } from 'node:crypto';

import {
  AdminDashboardSchema,
  dataOf,
  ErrorBodySchema,
  GAME_STATUSES,
  type BuildStatus,
  type GameStatus,
  type PermissionKey,
} from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';

const database = useTestDatabase();
const DashboardBody = dataOf(AdminDashboardSchema);

let testApp: TestApp;
let viewer: SignedInAdmin;

beforeAll(async () => {
  testApp = await buildTestApp({ database: database.client });
  viewer = await loginAsAdmin(database.client, { permissions: ['dashboard.view', 'games.view'] });
});

afterAll(async () => {
  await testApp.close();
});

function unique(): string {
  return randomBytes(5).toString('hex');
}

async function createGame(status: GameStatus, options: { deleted?: boolean } = {}) {
  const game = await database.client.game.create({
    data: {
      gameKey: `g${unique()}`,
      slug: `game-${unique()}`,
      title: `Game ${unique()}`,
      integrationMethod: 'ZIP_UPLOAD',
      ...(options.deleted === true ? { deletedAt: new Date() } : {}),
    },
  });
  if (status === 'PUBLISHED') {
    // A published game needs a live build (database check).
    const build = await createBuild(game.id, 'READY');
    await database.client.game.update({
      where: { id: game.id },
      data: { status, activeBuildId: build.id, publishedAt: new Date() },
    });
  } else if (status === 'SCHEDULED') {
    await database.client.game.update({
      where: { id: game.id },
      data: { status, scheduledPublishAt: new Date(Date.now() + 86_400_000) },
    });
  } else if (status !== 'DRAFT') {
    await database.client.game.update({ where: { id: game.id }, data: { status } });
  }
  return game;
}

let nextVersion = 1;
async function createBuild(
  gameId: string,
  status: BuildStatus,
  options: { filesDeleted?: boolean; createdAt?: Date } = {},
) {
  nextVersion += 1;
  return database.client.gameBuild.create({
    data: {
      gameId,
      versionNumber: nextVersion,
      status,
      storagePrefix: `games/${unique()}/`,
      entryPoint: 'index.html',
      ...(options.filesDeleted === true ? { filesDeletedAt: new Date() } : {}),
      ...(options.createdAt === undefined ? {} : { createdAt: options.createdAt }),
    },
  });
}

async function dashboard(actor: SignedInAdmin = viewer) {
  const response = await testApp.app.inject({
    method: 'GET',
    url: '/v1/admin/dashboard',
    cookies: actor.cookies,
  });
  expect(response.statusCode, response.body).toBe(200);
  expect(response.headers['cache-control']).toBe('no-store');
  return DashboardBody.parse(response.json()).data;
}

describe('GET /v1/admin/dashboard', () => {
  it('answers zeros for every status before there is anything', async () => {
    const numbers = await dashboard();
    expect(numbers).toEqual({
      gamesByStatus: Object.fromEntries(GAME_STATUSES.map((status) => [status, 0])),
      buildsInProgress: 0,
      buildsFailed: 0,
      recentBuilds: [],
      // The Phase 7 parts until P7-BE-08 fills them.
      activity: null,
      pendingSubmissions: null,
      queues: null,
      storage: null,
      recentActivity: null,
      ads: null,
    });
  });

  it('counts games per status and builds in progress and failed, leaving out the bin and deleted builds', async () => {
    const drafts = [await createGame('DRAFT'), await createGame('DRAFT')];
    await createGame('IN_REVIEW');
    // Its live build is READY: in neither build number.
    await createGame('PUBLISHED');
    await createGame('SCHEDULED');
    await createGame('HIDDEN');
    await createGame('ARCHIVED');
    const binned = await createGame('DRAFT', { deleted: true });
    const [first, second] = drafts;
    if (first === undefined || second === undefined) {
      throw new Error('Two drafts were made.');
    }
    for (const status of ['UPLOADING', 'QUEUED', 'SCANNING', 'PROCESSING'] as const) {
      await createBuild(first.id, status);
    }
    await createBuild(first.id, 'FAILED');
    await createBuild(second.id, 'REJECTED');
    await createBuild(second.id, 'READY');
    // Left out: a deleted failed build, and builds of a game in the bin.
    await createBuild(second.id, 'FAILED', { filesDeleted: true });
    await createBuild(binned.id, 'QUEUED');
    await createBuild(binned.id, 'FAILED');

    const numbers = await dashboard();

    expect(numbers.gamesByStatus).toEqual({
      DRAFT: 2,
      IN_REVIEW: 1,
      SCHEDULED: 1,
      PUBLISHED: 1,
      HIDDEN: 1,
      ARCHIVED: 1,
    });
    expect(numbers.buildsInProgress).toBe(4);
    expect(numbers.buildsFailed).toBe(2);
  });

  it('lists the five newest builds, newest first, with their game', async () => {
    const game = await createGame('DRAFT');
    const base = Date.now() + 60_000;
    const made = [];
    for (let index = 0; index < 6; index += 1) {
      made.push(await createBuild(game.id, 'READY', { createdAt: new Date(base + index * 1000) }));
    }
    // Newer than all of them but left out: deleted files, a game in the bin.
    await createBuild(game.id, 'READY', { filesDeleted: true, createdAt: new Date(base + 10_000) });
    const binned = await createGame('DRAFT', { deleted: true });
    await createBuild(binned.id, 'READY', { createdAt: new Date(base + 20_000) });

    const { recentBuilds } = await dashboard();

    expect(recentBuilds?.map((build) => build.id)).toEqual(
      made
        .slice(1)
        .reverse()
        .map((build) => build.id),
    );
    expect(recentBuilds?.[0]).toEqual({
      id: made[5]?.id,
      gameId: game.id,
      gameTitle: game.title,
      versionNumber: made[5]?.versionNumber,
      status: 'READY',
      createdAt: made[5]?.createdAt.toISOString(),
    });
  });

  it('gives the counts but not the builds to an admin who may not see games', async () => {
    const countsOnly = await loginAsAdmin(database.client, { permissions: ['dashboard.view'] });
    const numbers = await dashboard(countsOnly);
    expect(numbers.recentBuilds).toBeNull();
    expect(numbers.gamesByStatus.DRAFT).toBeGreaterThan(0);
  });

  it('needs dashboard.view and a session', async () => {
    const permissions: PermissionKey[] = ['games.view'];
    const other = await loginAsAdmin(database.client, { permissions });
    const refused = await testApp.app.inject({
      method: 'GET',
      url: '/v1/admin/dashboard',
      cookies: other.cookies,
    });
    expect(refused.statusCode).toBe(403);
    expect(ErrorBodySchema.parse(refused.json()).error.code).toBe('FORBIDDEN');
    const anonymous = await testApp.app.inject({ method: 'GET', url: '/v1/admin/dashboard' });
    expect(anonymous.statusCode).toBe(401);
  });
});
