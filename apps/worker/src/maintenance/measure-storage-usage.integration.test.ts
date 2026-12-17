/**
 * P7-BE-08: `measure-storage-usage` against a real database and the local Garage. The buckets are shared
 * with other test files, so a bucket's measured size is checked to hold at least this file's objects; the
 * game, build and temporary folder numbers are this file's own and are checked exactly. Running the job
 * twice on one day leaves one snapshot; snapshots older than a year are removed.
 */
import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { BUCKETS } from '@zappyo/storage';
import { STORAGE_BUCKETS, StorageUsageSchema } from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { JobContext } from '#src/common/define-job.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import {
  captureEmails,
  captureLogger,
  unusedClamav,
  unusedInternalApi,
  useTestStorage,
} from '#test/helpers/test-worker.js';

import { measureStorageUsageJob, utcDayOf } from './measure-storage-usage.job.js';

const database = useTestDatabase();
const storage = useTestStorage();
const DAY_MS = 86_400_000;
const NOW = new Date('2026-12-17T04:15:00.000Z');
const PREFIX = `measure-storage-test-${randomBytes(6).toString('hex')}/`;
/** Bytes this file puts in each bucket. */
const OBJECT_BYTES = { quarantine: 11, games: 1_000, media: 250 } as const;

let tempDir: string;

function context(): JobContext {
  return {
    jobId: '1',
    attempt: 1,
    requestId: null,
    signal: new AbortController().signal,
    logger: captureLogger().logger,
    database: database.client,
    email: captureEmails().transport,
    storage,
    clamav: unusedClamav(),
    tempDir,
    internalApi: unusedInternalApi(),
    website: null,
    now: () => NOW,
  };
}

async function run(): Promise<void> {
  await measureStorageUsageJob.run(
    {
      id: '1',
      name: 'measure-storage-usage',
      data: { payload: {}, requestId: null },
      attemptsMade: 0,
    },
    context(),
    new AbortController().signal,
  );
}

let biggerGameId: string;
let smallerGameId: string;
let oldBuildId: string;

beforeAll(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'measure-storage-'));
  await mkdir(join(tempDir, 'build-1'));
  await writeFile(join(tempDir, 'build-1', 'a.bin'), Buffer.alloc(300));
  await writeFile(join(tempDir, 'b.bin'), Buffer.alloc(45));

  for (const bucket of BUCKETS) {
    await storage.putObject(bucket, `${PREFIX}object.bin`, Buffer.alloc(OBJECT_BYTES[bucket]), {
      contentType: 'application/octet-stream',
    });
  }

  const admin = await database.client.adminUser.create({
    data: {
      email: `storage-${randomBytes(4).toString('hex')}@example.com`,
      displayName: 'Storage',
      passwordHash: 'unused',
    },
  });
  const category = await database.client.category.create({
    data: { slug: 'storage', name: 'Storage' },
  });
  const game = (title: string) =>
    database.client.game.create({
      data: {
        gameKey: `g${randomBytes(5).toString('hex')}`,
        slug: `game-${randomBytes(5).toString('hex')}`,
        title,
        integrationMethod: 'ZIP_UPLOAD',
        primaryCategoryId: category.id,
      },
    });
  const build = (gameId: string, versionNumber: number, bytes: number, ageDays: number) =>
    database.client.gameBuild.create({
      data: {
        gameId,
        versionNumber,
        status: 'READY',
        storagePrefix: 'games/unused/',
        entryPoint: 'index.html',
        uploadedByAdminId: admin.id,
        totalSizeBytes: BigInt(bytes),
        createdAt: new Date(NOW.getTime() - ageDays * DAY_MS),
      },
    });
  const bigger = await game('Bigger');
  const smaller = await game('Smaller');
  biggerGameId = bigger.id;
  smallerGameId = smaller.id;
  // The bigger game: the active build and four older ones (two kept, one too young, one cleaned).
  const active = await build(bigger.id, 5, 5_000, 1);
  await build(bigger.id, 4, 400, 1);
  await build(bigger.id, 3, 300, 60);
  await build(bigger.id, 2, 200, 3);
  oldBuildId = (await build(bigger.id, 1, 100, 60)).id;
  await database.client.game.update({
    where: { id: bigger.id },
    data: { activeBuildId: active.id },
  });
  await build(smaller.id, 1, 50, 60);
  // A failed build is never counted.
  await database.client.gameBuild.create({
    data: {
      gameId: smaller.id,
      versionNumber: 2,
      status: 'FAILED',
      storagePrefix: 'games/unused/',
      uploadedByAdminId: admin.id,
      totalSizeBytes: 9_999n,
    },
  });
  await database.client.siteSetting.upsert({
    where: { groupKey: 'games' },
    create: { groupKey: 'games', value: { keptInactiveBuilds: 1, inactiveBuildMinAgeDays: 30 } },
    update: { value: { keptInactiveBuilds: 1, inactiveBuildMinAgeDays: 30 } },
  });
});

afterAll(async () => {
  for (const bucket of BUCKETS) {
    await storage.deletePrefix(bucket, PREFIX);
  }
  await rm(tempDir, { recursive: true, force: true });
});

describe('measure-storage-usage', () => {
  it('measures every bucket, the biggest games, the builds to clean and the temporary folder', async () => {
    await run();

    const rows = await database.client.storageUsageSnapshot.findMany();
    expect(rows).toHaveLength(1);
    const [row] = rows;
    expect(row?.date).toEqual(utcDayOf(NOW));
    const usage = StorageUsageSchema.parse({
      status: 'MEASURED',
      measuredAt: row?.measuredAt.toISOString(),
      totalBytes: Number(row?.totalBytes),
      buckets: row?.buckets,
      biggestGames: row?.biggestGames,
      inactiveBuilds: row?.inactiveBuilds,
      temporaryFiles: { bytes: Number(row?.temporaryBytes), fileCount: row?.temporaryFileCount },
    });
    if (usage.status !== 'MEASURED') {
      throw new Error('The snapshot must be a measurement.');
    }

    expect(usage.buckets.map((bucket) => bucket.bucket)).toEqual([...STORAGE_BUCKETS]);
    for (const bucket of usage.buckets) {
      expect(bucket.bytes).toBeGreaterThanOrEqual(OBJECT_BYTES[bucket.bucket]);
      expect(bucket.objectCount).toBeGreaterThanOrEqual(1);
    }
    expect(usage.totalBytes).toBe(usage.buckets.reduce((sum, bucket) => sum + bucket.bytes, 0));

    expect(
      usage.biggestGames.map(({ game, bytes, buildCount }) => [game.id, bytes, buildCount]),
    ).toEqual([
      [biggerGameId, 6_000, 5],
      [smallerGameId, 50, 1],
    ]);
    // Kept: the active build, the newest inactive one (keptInactiveBuilds 1) and one too young.
    // Oldest first; both were made 60 days ago, so the order between them is by id.
    expect(
      usage.inactiveBuilds.builds.map((build) => build.versionNumber).sort((a, b) => a - b),
    ).toEqual([1, 3]);
    expect(new Set(usage.inactiveBuilds.builds.map((build) => build.game.id))).toEqual(
      new Set([biggerGameId]),
    );
    expect(usage.inactiveBuilds.builds.map((build) => build.id)).toContain(oldBuildId);
    expect(usage.inactiveBuilds).toMatchObject({ count: 2, bytes: 400 });
    expect(usage.temporaryFiles).toEqual({ bytes: 345, fileCount: 2 });
    expect(JSON.stringify(usage)).not.toContain('games/unused/');
  });

  it('keeps one snapshot a day however often it runs, and removes those older than a year', async () => {
    await database.client.storageUsageSnapshot.create({
      data: {
        date: new Date(utcDayOf(NOW).getTime() - 400 * DAY_MS),
        measuredAt: new Date(NOW.getTime() - 400 * DAY_MS),
        totalBytes: 1n,
        buckets: [],
        biggestGames: [],
        inactiveBuilds: { builds: [], count: 0, bytes: 0 },
        temporaryBytes: 0n,
        temporaryFileCount: 0,
      },
    });
    await run();
    await run();
    const rows = await database.client.storageUsageSnapshot.findMany();
    expect(rows.map((row) => row.date)).toEqual([utcDayOf(NOW)]);
  });
});
