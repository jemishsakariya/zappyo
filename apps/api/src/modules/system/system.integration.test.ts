/**
 * P7-BE-08 (system part) against a real database and real BullMQ queues in Redis: the queue counts, the job
 * list (filters, paging, never a payload, error text without addresses or links), failed builds, storage
 * usage before and after the first measurement, and the permissions of each route.
 */
import { randomUUID } from 'node:crypto';

import {
  dataOf,
  ErrorBodySchema,
  FailedBuildSchema,
  listOf,
  QUEUE_NAMES,
  SystemJobSchema,
  SystemQueuesSchema,
  SystemStorageUsageSchema,
} from '@zappyo/validation';
import { Queue, Worker } from 'bullmq';
import { pino } from 'pino';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createQueueInspector, type QueueInspector } from '#src/common/queues/queue-inspector.js';
import { buildTestApp, type TestApp } from '#test/helpers/build-test-app.js';
import { createReadyGame } from '#test/helpers/factories/index.js';
import { loginAsAdmin, type SignedInAdmin } from '#test/helpers/login-as-admin.js';
import { useTestDatabase } from '#test/helpers/test-database.js';

const database = useTestDatabase();

const QueuesBody = dataOf(SystemQueuesSchema);
const JobsBody = listOf(SystemJobSchema);
const FailedBody = listOf(FailedBuildSchema);
const StorageBody = dataOf(SystemStorageUsageSchema);

/** This file's own BullMQ prefix, so no other test or a running worker sees its queues. */
const PREFIX = `zappyo-test-system-${randomUUID().slice(0, 8)}`;
/** UUID v7 ids, as the API writes them. */
const GAME_ID = '0190f0f0-0000-7000-8000-0000000000a1';
const BUILD_ID = '0190f0f0-0000-7000-8000-0000000000b1';
const ONE_TIME_LINK = 'https://admin.zappyo.test/reset-password?token=secret-token-123';

let testApp: TestApp;
let inspector: QueueInspector;
let operator: SignedInAdmin;
let settingsAdmin: SignedInAdmin;
let nobody: SignedInAdmin;
const queues: Queue[] = [];

function queueOf(name: (typeof QUEUE_NAMES)[number]): Queue {
  const queue = new Queue(name, { connection: { url: inject('redisUrl') }, prefix: PREFIX });
  queues.push(queue);
  return queue;
}

/** Fails one `send-email` job with an error that names an address and a one-time link. */
async function failOneEmail(): Promise<void> {
  const worker = new Worker(
    'email',
    () => {
      throw new Error(`Could not send to player@example.com: see ${ONE_TIME_LINK}`);
    },
    { connection: { url: inject('redisUrl') }, prefix: PREFIX, autorun: false },
  );
  const failed = new Promise<void>((resolve) => {
    worker.on('failed', () => {
      resolve();
    });
  });
  void worker.run();
  await failed;
  await worker.close();
}

beforeAll(async () => {
  inspector = createQueueInspector({
    redisUrl: inject('redisUrl'),
    prefix: PREFIX,
    logger: pino({ level: 'silent' }),
  });
  testApp = await buildTestApp({ database: database.client, queues: inspector });
  operator = await loginAsAdmin(database.client, { permissions: ['games.view'] });
  settingsAdmin = await loginAsAdmin(database.client, { permissions: ['settings.manage'] });
  nobody = await loginAsAdmin(database.client, { permissions: ['pages.manage'] });

  await queueOf('game-processing').add(
    'process-build',
    { payload: { gameId: GAME_ID, buildId: BUILD_ID, storageKey: 'quarantine/secret.zip' } },
    { jobId: `process-build.${BUILD_ID}` },
  );
  await queueOf('maintenance').add(
    'purge-soft-deleted',
    { payload: {} },
    { delay: 60_000, jobId: 'purge-soft-deleted.later' },
  );
  await queueOf('email').add(
    'send-email',
    {
      payload: {
        to: 'player@example.com',
        subject: 'Reset your password',
        html: `<a href="${ONE_TIME_LINK}">Reset</a>`,
        gameId: GAME_ID,
      },
    },
    { attempts: 1 },
  );
  await failOneEmail();
});

afterAll(async () => {
  await testApp.close();
  for (const queue of queues) {
    await queue.obliterate({ force: true });
    await queue.close();
  }
  await inspector.close();
});

function get(url: string, as: SignedInAdmin = operator) {
  return testApp.app.inject({ url, cookies: as.cookies });
}

describe('GET /v1/admin/system/queues', () => {
  it('counts every queue, in order', async () => {
    const response = await get('/v1/admin/system/queues');
    expect(response.statusCode, response.body).toBe(200);
    const { queues: counts } = QueuesBody.parse(response.json()).data;
    expect(counts.map((queue) => queue.queue)).toEqual([...QUEUE_NAMES]);
    expect(counts.find((queue) => queue.queue === 'game-processing')).toMatchObject({
      waiting: 1,
      failed: 0,
      isPaused: false,
    });
    expect(counts.find((queue) => queue.queue === 'maintenance')).toMatchObject({ delayed: 1 });
    expect(counts.find((queue) => queue.queue === 'email')).toMatchObject({
      failed: 1,
      waiting: 0,
    });
  });
});

describe('GET /v1/admin/system/jobs', () => {
  it('lists every job newest first with named fields only, never the payload', async () => {
    const response = await get('/v1/admin/system/jobs');
    expect(response.statusCode, response.body).toBe(200);
    const page = JobsBody.parse(response.json());
    expect(page.meta.total).toBe(3);
    expect(page.data.map((job) => job.name).sort()).toEqual(
      ['process-build', 'purge-soft-deleted', 'send-email'].sort(),
    );
    for (const job of page.data) {
      expect(Object.keys(job).sort()).toEqual(Object.keys(SystemJobSchema.shape).sort());
    }
    for (const secret of [
      'quarantine/secret.zip',
      'player@example.com',
      'secret-token-123',
      'payload',
    ]) {
      expect(response.body).not.toContain(secret);
    }
    expect(page.data.find((job) => job.name === 'process-build')).toMatchObject({
      id: `process-build.${BUILD_ID}`,
      queue: 'game-processing',
      state: 'WAITING',
      gameId: GAME_ID,
      buildId: BUILD_ID,
      submissionId: null,
    });
  });

  it('shows a failed job’s error without addresses or links, and no ids for an email', async () => {
    const response = await get('/v1/admin/system/jobs?state=FAILED');
    const page = JobsBody.parse(response.json());
    expect(page.data).toHaveLength(1);
    expect(page.data[0]).toMatchObject({
      name: 'send-email',
      state: 'FAILED',
      attemptsMade: 1,
      maxAttempts: 1,
      gameId: null,
      failedReason: 'Could not send to [address removed]: see [link removed]',
    });
    expect(page.data[0]?.finishedAt).not.toBeNull();
  });

  it('filters by queue and state, and pages', async () => {
    const delayed = JobsBody.parse(
      (await get('/v1/admin/system/jobs?queue=maintenance&state=DELAYED')).json(),
    );
    expect(delayed.data.map((job) => job.name)).toEqual(['purge-soft-deleted']);
    const none = JobsBody.parse((await get('/v1/admin/system/jobs?queue=analytics')).json());
    expect(none).toMatchObject({ data: [], meta: { total: 0 } });
    const second = JobsBody.parse((await get('/v1/admin/system/jobs?page=2&pageSize=2')).json());
    expect(second.data).toHaveLength(1);
    expect(second.meta).toMatchObject({ page: 2, total: 3, totalPages: 2 });
  });

  it('refuses an unknown queue', async () => {
    const response = await get('/v1/admin/system/jobs?queue=nowhere');
    expect(response.statusCode).toBe(400);
    expect(ErrorBodySchema.parse(response.json()).error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /v1/admin/system/failed-builds', () => {
  it('lists failed and rejected builds newest first, not those of a binned game or without files', async () => {
    const categoryId = (
      await database.client.category.create({ data: { slug: 'system-games', name: 'System' } })
    ).id;
    const game = await createReadyGame(database.client, {
      adminUserId: operator.adminUserId,
      categoryId,
    });
    const binned = await createReadyGame(database.client, {
      adminUserId: operator.adminUserId,
      categoryId,
    });
    await database.client.game.update({
      where: { id: binned.id },
      data: { deletedAt: new Date() },
    });
    const build = (versionNumber: number, gameId: string, change: object) =>
      database.client.gameBuild.create({
        data: {
          gameId,
          versionNumber,
          storagePrefix: `games/unused-${String(versionNumber)}/`,
          uploadedByAdminId: operator.adminUserId,
          status: 'FAILED',
          ...change,
        },
      });
    const failed = await build(2, game.id, {
      errorCode: 'NO_ENTRY_POINT',
      errorMessage: 'The ZIP has no index.html.',
      updatedAt: new Date('2026-12-15T10:00:00.000Z'),
    });
    const rejected = await build(3, game.id, {
      status: 'REJECTED',
      errorCode: 'MALWARE_FOUND',
      updatedAt: new Date('2026-12-16T10:00:00.000Z'),
    });
    await build(4, game.id, { filesDeletedAt: new Date() });
    await build(2, binned.id, {});

    const response = await get('/v1/admin/system/failed-builds');
    expect(response.statusCode, response.body).toBe(200);
    const page = FailedBody.parse(response.json());
    expect(page.data.map((row) => row.id)).toEqual([rejected.id, failed.id]);
    expect(page.data[1]).toMatchObject({
      game: { id: game.id, slug: game.slug },
      versionNumber: 2,
      status: 'FAILED',
      errorCode: 'NO_ENTRY_POINT',
      errorMessage: 'The ZIP has no index.html.',
    });
  });
});

describe('GET /v1/admin/system/storage-usage', () => {
  it('says NEVER_MEASURED before the first run, then shows the newest snapshot', async () => {
    const never = await get('/v1/admin/system/storage-usage', settingsAdmin);
    expect(never.statusCode, never.body).toBe(200);
    expect(StorageBody.parse(never.json()).data).toEqual({ status: 'NEVER_MEASURED' });

    const snapshot = (date: string, totalBytes: bigint) =>
      database.client.storageUsageSnapshot.create({
        data: {
          date: new Date(`${date}T00:00:00.000Z`),
          measuredAt: new Date(`${date}T04:15:00.000Z`),
          totalBytes,
          buckets: [
            { bucket: 'quarantine', bytes: 0, objectCount: 0 },
            { bucket: 'games', bytes: Number(totalBytes), objectCount: 3 },
            { bucket: 'media', bytes: 0, objectCount: 0 },
          ],
          biggestGames: [],
          inactiveBuilds: { builds: [], count: 0, bytes: 0 },
          temporaryBytes: 10n,
          temporaryFileCount: 1,
        },
      });
    await snapshot('2026-12-15', 100n);
    await snapshot('2026-12-16', 250n);

    const measured = await get('/v1/admin/system/storage-usage', settingsAdmin);
    expect(StorageBody.parse(measured.json()).data).toMatchObject({
      status: 'MEASURED',
      measuredAt: '2026-12-16T04:15:00.000Z',
      totalBytes: 250,
      temporaryFiles: { bytes: 10, fileCount: 1 },
    });
    expect(measured.body).not.toMatch(/games\/g[0-9a-f]+\//);
  });
});

describe('permissions', () => {
  it('queues, jobs and failed builds need games.view; storage usage needs settings.manage', async () => {
    for (const url of [
      '/v1/admin/system/queues',
      '/v1/admin/system/jobs',
      '/v1/admin/system/failed-builds',
    ]) {
      expect((await get(url, nobody)).statusCode, url).toBe(403);
      expect((await get(url, settingsAdmin)).statusCode, url).toBe(403);
    }
    expect((await get('/v1/admin/system/storage-usage', operator)).statusCode).toBe(403);
    expect((await get('/v1/admin/system/storage-usage', nobody)).statusCode).toBe(403);
    const anonymous = await testApp.app.inject({ url: '/v1/admin/system/queues' });
    expect(anonymous.statusCode).toBe(401);
  });
});
