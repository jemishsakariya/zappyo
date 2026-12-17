/**
 * P7-BE-12 (`purge-soft-deleted`): `POST /internal/purge-binned-games` against a real database. A game in
 * the bin for longer than `GAME_BIN_RETENTION_DAYS` is deleted forever the way `delete-forever` deletes it
 * (decision BE-0012: its rows go, `delete-game-files` is queued with every build, the audit log names the
 * system); a game binned more recently, an active game and a busy game are kept; a second run changes
 * nothing (decision BE-0031).
 */
import {
  dataOf,
  DELETE_GAME_FILES,
  GAME_BIN_RETENTION_DAYS,
  INTERNAL_PURGE_BINNED_GAMES_PATH,
  PurgedBinnedGamesSchema,
} from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildTestApp, TEST_INTERNAL_SECRET, type TestApp } from '#test/helpers/build-test-app.js';
import { createAdminUser, createReadyGame } from '#test/helpers/factories/index.js';
import { useTestDatabase } from '#test/helpers/test-database.js';

const database = useTestDatabase();
const PurgedBody = dataOf(PurgedBinnedGamesSchema);
const DAY_MS = 86_400_000;

let testApp: TestApp;
let adminUserId: string;
let categoryId: string;

beforeAll(async () => {
  testApp = await buildTestApp({ database: database.client });
  adminUserId = (await createAdminUser(database.client)).id;
  categoryId = (
    await database.client.category.create({ data: { slug: 'purge-games', name: 'Purge games' } })
  ).id;
});

afterAll(async () => {
  await testApp.close();
});

function purge(secret: string | null = TEST_INTERNAL_SECRET) {
  return testApp.app.inject({
    method: 'POST',
    url: INTERNAL_PURGE_BINNED_GAMES_PATH,
    headers: secret === null ? {} : { 'x-internal-secret': secret },
  });
}

/** A game with two builds, in the bin since `binnedDaysAgo` days (or not binned). */
async function gameBinned(binnedDaysAgo: number | null) {
  const game = await createReadyGame(database.client, { adminUserId, categoryId });
  const second = await database.client.gameBuild.create({
    data: {
      gameId: game.id,
      versionNumber: 2,
      status: 'FAILED',
      storagePrefix: 'games/unused/',
      uploadedByAdminId: adminUserId,
    },
  });
  if (binnedDaysAgo !== null) {
    await database.client.game.update({
      where: { id: game.id },
      data: { deletedAt: new Date(Date.now() - binnedDaysAgo * DAY_MS) },
    });
  }
  const { gameKey } = await database.client.game.findUniqueOrThrow({
    where: { id: game.id },
    select: { gameKey: true },
  });
  const builds = await database.client.gameBuild.findMany({
    where: { gameId: game.id },
    select: { id: true },
  });
  expect(builds.map((build) => build.id)).toContain(second.id);
  return { id: game.id, gameKey, buildIds: builds.map((build) => build.id) };
}

describe('POST /internal/purge-binned-games', () => {
  it('deletes forever only the games in the bin for longer than the retention, once', async () => {
    const old = await gameBinned(GAME_BIN_RETENTION_DAYS + 1);
    const recent = await gameBinned(GAME_BIN_RETENTION_DAYS - 1);
    const active = await gameBinned(null);
    const busy = await gameBinned(GAME_BIN_RETENTION_DAYS + 5);
    await database.client.gameBuild.updateMany({
      where: { gameId: busy.id, versionNumber: 2 },
      data: { status: 'PROCESSING' },
    });
    const jobsBefore = testApp.jobs.length;

    const response = await purge();
    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(PurgedBody.parse(response.json()).data).toEqual({
      deleted: [old.id],
      skipped: [busy.id],
    });

    expect(await database.client.game.count({ where: { id: old.id } })).toBe(0);
    expect(await database.client.gameBuild.count({ where: { gameId: old.id } })).toBe(0);
    for (const kept of [recent, active, busy]) {
      expect(await database.client.game.count({ where: { id: kept.id } })).toBe(1);
      expect(await database.client.gameBuild.count({ where: { gameId: kept.id } })).toBe(2);
    }
    const queued = testApp.jobs.slice(jobsBefore);
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({ name: 'delete-game-files', replaceFinished: true });
    expect(queued[0]?.payload).toMatchObject({ gameId: old.id, gameKey: old.gameKey });
    expect(DELETE_GAME_FILES.payload.parse(queued[0]?.payload).buildIds.sort()).toEqual(
      [...old.buildIds].sort(),
    );
    const entry = await database.client.auditLog.findFirstOrThrow({
      where: { action: 'games.deleted_forever', entityId: old.id },
    });
    expect(entry.adminUserId).toBeNull();
    expect(entry.summary).toMatch(/forever after 30 days in the bin/u);

    // Again: nothing more to delete, nothing queued.
    const again = await purge();
    expect(PurgedBody.parse(again.json()).data).toEqual({ deleted: [], skipped: [busy.id] });
    expect(testApp.jobs.slice(jobsBefore)).toHaveLength(1);
  });

  it('answers 403 without the internal secret', async () => {
    expect((await purge(null)).statusCode).toBe(403);
    expect((await purge('wrong-secret')).statusCode).toBe(403);
  });
});
