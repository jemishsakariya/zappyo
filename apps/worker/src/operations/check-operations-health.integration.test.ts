/**
 * P8-BE-12 against the real Redis queues, database and ClamAV daemon: `check-operations-health`, run by the
 * worker runtime from its queue, reads each fact for real and reports each problem to the error tracker under
 * its fixed name (a recording transport stands in for Sentry). The runtime reports the unknown job it failed
 * for good, with its job id and queue.
 */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createNodeMonitor } from '@zappyo/monitoring/node';
import { createRecordingTransport } from '@zappyo/monitoring/testing';
import { CHECK_OPERATIONS_HEALTH, SEND_EMAIL } from '@zappyo/validation';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createWorkerRuntime } from '#src/common/runtime.js';
import { DEFAULT_CONCURRENCY, type OperationsConfig } from '#src/config/config.js';
import { createClamavClient } from '#src/security-scanning/clamav-client.js';
import { useTestDatabase } from '#test/helpers/test-database.js';
import {
  captureEmails,
  captureLogger,
  unusedInternalApi,
  unusedStorage,
  useTestQueues,
  waitForState,
} from '#test/helpers/test-worker.js';

import { checkOperationsHealthJob } from './check-operations-health.job.js';
import { OPERATIONS_EVENTS } from './operations-checks.js';
import { createOperationsProbes } from './operations-probes.js';

const database = useTestDatabase();
const queues = useTestQueues();
const clamav = createClamavClient(inject('clamav'));

const HOUR_MS = 3_600_000;
let folder: string;

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'zappyo-operations-'));
});

afterAll(async () => {
  await rm(folder, { recursive: true, force: true });
});

/** A one-day self-signed certificate made at test time; no key is ever committed. */
function makeCertificate(): string {
  const certificate = join(folder, 'origin.pem');
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'ec',
      '-pkeyopt',
      'ec_paramgen_curve:prime256v1',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=zappyo.test',
      '-keyout',
      join(folder, 'origin.key'),
      '-out',
      certificate,
    ],
    { stdio: 'ignore' },
  );
  return certificate;
}

async function createFailedBuild(): Promise<void> {
  const unique = randomBytes(6).toString('hex');
  const admin = await database.client.adminUser.create({
    data: { email: `operations-${unique}@zappyo.test`, displayName: 'Uploader' },
  });
  const game = await database.client.game.create({
    data: {
      gameKey: `g${unique}`,
      slug: `game-${unique}`,
      title: 'Broken',
      integrationMethod: 'ZIP_UPLOAD',
    },
  });
  const session = await database.client.uploadSession.create({
    data: {
      purpose: 'GAME_BUILD',
      kind: 'ZIP',
      status: 'COMPLETED',
      gameId: game.id,
      storageKey: '',
      fileName: 'game.zip',
      declaredSizeBytes: 3n,
      createdByAdminId: admin.id,
      expiresAt: new Date(Date.now() + HOUR_MS),
      completedAt: new Date(),
    },
  });
  await database.client.gameBuild.create({
    data: {
      gameId: game.id,
      versionNumber: 1,
      status: 'FAILED',
      uploadSessionId: session.id,
      storagePrefix: '',
      entryPoint: 'index.html',
    },
  });
}

describe('check-operations-health', () => {
  it('reports each problem under its fixed name, and the job the worker failed for good', async () => {
    const backupMarker = join(folder, 'last-backup');
    await writeFile(backupMarker, '');
    const thirtyHoursAgo = new Date(Date.now() - 30 * HOUR_MS);
    await utimes(backupMarker, thirtyHoursAgo, thirtyHoursAgo);
    const config: OperationsConfig = {
      dataVolumePath: folder,
      backupMarkerPath: backupMarker,
      tlsCertificatePath: makeCertificate(),
      thresholds: {
        queueWaitingMax: 1,
        oldestWaitingMinutes: 10,
        failedJobsPerHour: 1,
        failedBuildsPerHour: 1,
        // Every disk is "almost full" at 99 %.
        diskFreePercentMin: 99,
        backupMaxAgeHours: 26,
        certificateMinDays: 14,
        // The local signatures are fresh; this one check is meant to pass.
        clamavSignaturesMaxAgeHours: 24 * 365,
      },
    };
    await createFailedBuild();
    // Two emails wait (nothing runs the email queue here), the first for 20 minutes.
    await queues
      .queue('email')
      .add(
        SEND_EMAIL.name,
        { payload: {}, requestId: null },
        { timestamp: Date.now() - 20 * 60_000 },
      );
    await queues.queue('email').add(SEND_EMAIL.name, { payload: {}, requestId: null });

    const recording = createRecordingTransport();
    const monitor = createNodeMonitor({
      dsn: 'https://public@sentry.zappyo.test/3',
      environment: 'test',
      release: 'test-release',
      service: 'worker',
      transport: recording.transport,
    });
    const captured = captureLogger();
    const probes = createOperationsProbes({
      redisUrl: queues.redisUrl,
      prefix: queues.prefix,
      database: database.client,
      clamav,
      logger: captured.logger,
    });
    const runtime = createWorkerRuntime({
      redisUrl: queues.redisUrl,
      prefix: queues.prefix,
      services: {
        logger: captured.logger,
        database: database.client,
        email: captureEmails().transport,
        storage: unusedStorage(),
        clamav,
        tempDir: join(folder, 'worker-temp'),
        internalApi: unusedInternalApi(),
        website: null,
        monitor,
        operations: { config, probes },
        now: () => new Date(),
      },
      jobs: [checkOperationsHealthJob],
      concurrency: DEFAULT_CONCURRENCY,
      shutdownTimeoutMs: 5_000,
      queues: ['maintenance'],
    });
    await runtime.start();

    // No job of this name runs on the maintenance queue: it fails for good at once.
    const unknown = await queues
      .queue('maintenance')
      .add('no-such-job', { payload: {}, requestId: 'req-unknown' }, { attempts: 3 });
    await waitForState(queues.queue('maintenance'), unknown.id ?? '', ['failed']);
    const health = await queues.add(CHECK_OPERATIONS_HEALTH, {});
    await waitForState(queues.queue('maintenance'), health.id ?? '', ['completed']);
    await runtime.close();
    await probes.close();
    await monitor.close(2_000);

    const named = recording.events
      .filter((event) => event.tags?.event !== undefined)
      .map((event) => [event.message, event.tags?.queue ?? event.tags?.volume ?? null]);
    expect(named).toEqual(
      expect.arrayContaining([
        [OPERATIONS_EVENTS.failedJobs, 'maintenance'],
        [OPERATIONS_EVENTS.queueBacklog, 'email'],
        [OPERATIONS_EVENTS.queueStalled, 'email'],
        [OPERATIONS_EVENTS.failedBuilds, null],
        [OPERATIONS_EVENTS.diskSpaceLow, 'temp'],
        [OPERATIONS_EVENTS.diskSpaceLow, 'data'],
        [OPERATIONS_EVENTS.backupStale, null],
        [OPERATIONS_EVENTS.certificateExpiring, null],
      ]),
    );
    expect(named.map(([name]) => name)).not.toContain(OPERATIONS_EVENTS.clamavSignaturesStale);
    expect(named.map(([name]) => name)).not.toContain(OPERATIONS_EVENTS.checkFailed);
    expect(named).toHaveLength(8);

    const failures = recording.events.filter((event) => event.tags?.event === undefined);
    expect(failures).toHaveLength(1);
    expect(failures[0]?.tags).toMatchObject({
      service: 'worker',
      jobId: unknown.id,
      jobName: 'no-such-job',
      queue: 'maintenance',
      requestId: 'req-unknown',
    });
    expect(failures[0]?.release).toBe('test-release');
    expect(captured.lines.find((line) => line.msg === 'operations checks done')).toMatchObject({
      problems: 8,
      skipped: 0,
      failed: 0,
    });
  });

  it('sends nothing without a DSN, and skips the checks whose path is not set', async () => {
    const captured = captureLogger();
    const probes = createOperationsProbes({
      redisUrl: queues.redisUrl,
      prefix: queues.prefix,
      database: database.client,
      clamav,
      logger: captured.logger,
    });
    const monitor = createNodeMonitor({
      dsn: null,
      environment: 'test',
      release: null,
      service: 'worker',
    });

    await checkOperationsHealthJob.run(
      {
        id: 'by-hand',
        name: CHECK_OPERATIONS_HEALTH.name,
        data: { payload: {}, requestId: null },
        attemptsMade: 0,
      },
      {
        logger: captured.logger,
        database: database.client,
        email: captureEmails().transport,
        storage: unusedStorage(),
        clamav,
        tempDir: folder,
        internalApi: unusedInternalApi(),
        website: null,
        monitor,
        operations: {
          config: {
            dataVolumePath: null,
            backupMarkerPath: null,
            tlsCertificatePath: null,
            thresholds: {
              queueWaitingMax: 1_000,
              oldestWaitingMinutes: 1_000,
              failedJobsPerHour: 1_000,
              failedBuildsPerHour: 1_000,
              diskFreePercentMin: 1,
              backupMaxAgeHours: 26,
              certificateMinDays: 14,
              clamavSignaturesMaxAgeHours: 24 * 365,
            },
          },
          probes,
        },
        now: () => new Date(),
      },
      new AbortController().signal,
    );
    await probes.close();

    expect(monitor.isEnabled).toBe(false);
    expect(
      captured.lines
        .filter((line) => line.msg === 'operations check skipped')
        .map((line) => line.check),
    ).toEqual(['disk-data', 'backup', 'certificate']);
    expect(captured.lines.find((line) => line.msg === 'operations checks done')).toMatchObject({
      problems: 0,
      skipped: 3,
      failed: 0,
    });
  });
});
