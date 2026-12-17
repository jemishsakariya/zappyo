import type { ErrorMonitor, NamedEventContext } from '@zappyo/monitoring';
import { DISABLED_MONITOR } from '@zappyo/monitoring';
import { describe, expect, it } from 'vitest';

import type { OperationsConfig } from '../config/config.js';
import { captureLogger } from '#test/helpers/test-worker.js';
import {
  OPERATIONS_EVENTS,
  operationsChecks,
  runOperationsChecks,
  type OperationsProbes,
  type QueueHealth,
} from './operations-checks.js';

const NOW = new Date('2026-12-17T12:00:00Z');
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const GIGABYTE = 1024 ** 3;

const CONFIG: OperationsConfig = {
  dataVolumePath: '/srv/zappyo',
  backupMarkerPath: '/srv/zappyo/backups/last-success',
  tlsCertificatePath: '/etc/zappyo/tls/origin.pem',
  thresholds: {
    queueWaitingMax: 500,
    oldestWaitingMinutes: 15,
    failedJobsPerHour: 5,
    failedBuildsPerHour: 3,
    diskFreePercentMin: 10,
    backupMaxAgeHours: 26,
    certificateMinDays: 14,
    clamavSignaturesMaxAgeHours: 48,
  },
};

function quietQueue(queue: QueueHealth['queue']): QueueHealth {
  return { queue, waiting: 0, isPaused: false, oldestWaitingSince: null, failedSince: 0 };
}

/** Probes of a healthy system; each test changes what it checks. */
function healthyProbes(changes: Partial<OperationsProbes> = {}): OperationsProbes {
  return {
    queues: () => Promise.resolve([quietQueue('email'), quietQueue('maintenance')]),
    failedBuildsSince: () => Promise.resolve(0),
    diskSpace: () => Promise.resolve({ freeBytes: 50 * GIGABYTE, totalBytes: 100 * GIGABYTE }),
    modifiedAt: () => Promise.resolve(new Date(NOW.getTime() - 3 * HOUR_MS)),
    certificateExpiresAt: () => Promise.resolve(new Date(NOW.getTime() + 90 * DAY_MS)),
    clamavSignaturesBuiltAt: () => Promise.resolve(new Date(NOW.getTime() - 5 * HOUR_MS)),
    ...changes,
  };
}

interface Recorded {
  name: string;
  context: NamedEventContext | undefined;
}

async function run(probes: OperationsProbes, config: OperationsConfig = CONFIG) {
  const events: Recorded[] = [];
  const monitor: ErrorMonitor = {
    ...DISABLED_MONITOR,
    captureEvent(name, context) {
      events.push({ name, context });
    },
  };
  const { logger, lines } = captureLogger();
  const checks = operationsChecks({ config, tempDir: '/tmp/zappyo-worker', probes, now: NOW });
  const summary = await runOperationsChecks(checks, { logger, monitor });
  return { events, lines, summary };
}

describe('the operations health checks', () => {
  it('reports nothing for a healthy system', async () => {
    const { events, summary } = await run(healthyProbes());

    expect(events).toEqual([]);
    expect(summary).toEqual({ problems: 0, skipped: 0, failed: 0 });
  });

  it('reports a queue with too many waiting jobs and one whose oldest job waits too long', async () => {
    const { events, lines } = await run(
      healthyProbes({
        queues: () =>
          Promise.resolve([
            { ...quietQueue('email'), waiting: 501 },
            {
              ...quietQueue('game-processing'),
              waiting: 2,
              oldestWaitingSince: new Date(NOW.getTime() - 20 * MINUTE_MS),
            },
          ]),
      }),
    );

    expect(events).toEqual([
      {
        name: OPERATIONS_EVENTS.queueBacklog,
        context: {
          level: 'warning',
          groupBy: ['email'],
          tags: { check: 'queues', queue: 'email', waiting: 501 },
        },
      },
      {
        name: OPERATIONS_EVENTS.queueStalled,
        context: {
          level: 'warning',
          groupBy: ['game-processing'],
          tags: { check: 'queues', queue: 'game-processing', oldestWaitingMinutes: 20 },
        },
      },
    ]);
    expect(lines.filter((line) => line.level === 'warn')).toHaveLength(2);
  });

  it('leaves a paused queue’s waiting jobs alone but still counts its failures', async () => {
    const { events } = await run(
      healthyProbes({
        queues: () =>
          Promise.resolve([
            {
              ...quietQueue('media-processing'),
              isPaused: true,
              waiting: 10_000,
              oldestWaitingSince: new Date(NOW.getTime() - DAY_MS),
              failedSince: 5,
            },
          ]),
      }),
    );

    expect(events.map((event) => event.name)).toEqual([OPERATIONS_EVENTS.failedJobs]);
    expect(events[0]?.context?.tags).toMatchObject({
      queue: 'media-processing',
      failedLastHour: 5,
    });
  });

  it('asks for the failures of the last hour, reading only as many as the threshold', async () => {
    const asked: Array<{ since: Date; limit: number }> = [];
    await run(
      healthyProbes({
        queues: (since, limit) => {
          asked.push({ since, limit });
          return Promise.resolve([]);
        },
      }),
    );

    expect(asked).toEqual([{ since: new Date(NOW.getTime() - HOUR_MS), limit: 5 }]);
  });

  it('reports failed builds from the threshold up', async () => {
    const belowThreshold = await run(
      healthyProbes({ failedBuildsSince: () => Promise.resolve(2) }),
    );
    const atThreshold = await run(healthyProbes({ failedBuildsSince: () => Promise.resolve(3) }));

    expect(belowThreshold.events).toEqual([]);
    expect(atThreshold.events).toEqual([
      {
        name: OPERATIONS_EVENTS.failedBuilds,
        context: { level: 'warning', tags: { check: 'failed-builds', failedLastHour: 3 } },
      },
    ]);
  });

  it('reports each almost-full disk once, the temporary folder’s and the data volume’s', async () => {
    const asked: string[] = [];
    const { events } = await run(
      healthyProbes({
        diskSpace: (path) => {
          asked.push(path);
          return Promise.resolve({ freeBytes: 9 * GIGABYTE, totalBytes: 100 * GIGABYTE });
        },
      }),
    );

    expect(asked).toEqual(['/tmp/zappyo-worker', '/srv/zappyo']);
    expect(events.map((event) => [event.name, event.context?.groupBy])).toEqual([
      [OPERATIONS_EVENTS.diskSpaceLow, ['temp']],
      [OPERATIONS_EVENTS.diskSpaceLow, ['data']],
    ]);
    expect(events[0]?.context?.tags).toMatchObject({ freePercent: 9, freeMegabytes: 9 * 1024 });
  });

  it('reports a backup that is too old, and a missing marker', async () => {
    const old = await run(
      healthyProbes({ modifiedAt: () => Promise.resolve(new Date(NOW.getTime() - 27 * HOUR_MS)) }),
    );
    const missing = await run(healthyProbes({ modifiedAt: () => Promise.resolve(null) }));

    expect(old.events).toEqual([
      {
        name: OPERATIONS_EVENTS.backupStale,
        context: { level: 'warning', tags: { check: 'backup', ageHours: 27 } },
      },
    ]);
    expect(missing.events[0]?.context?.tags).toEqual({ check: 'backup', ageHours: 'none' });
  });

  it('reports a certificate that expires within the threshold', async () => {
    const expiresAt = new Date(NOW.getTime() + 10 * DAY_MS);
    const { events } = await run(
      healthyProbes({ certificateExpiresAt: () => Promise.resolve(expiresAt) }),
    );

    expect(events).toEqual([
      {
        name: OPERATIONS_EVENTS.certificateExpiring,
        context: {
          level: 'warning',
          tags: { check: 'certificate', daysLeft: 10, expiresAt: expiresAt.toISOString() },
        },
      },
    ]);
  });

  it('reports old ClamAV signatures, and a daemon without any', async () => {
    const old = await run(
      healthyProbes({
        clamavSignaturesBuiltAt: () => Promise.resolve(new Date(NOW.getTime() - 49 * HOUR_MS)),
      }),
    );
    const none = await run(healthyProbes({ clamavSignaturesBuiltAt: () => Promise.resolve(null) }));

    expect(old.events.map((event) => event.context?.tags)).toEqual([
      { check: 'clamav-signatures', ageHours: 49 },
    ]);
    expect(none.events.map((event) => event.name)).toEqual([
      OPERATIONS_EVENTS.clamavSignaturesStale,
    ]);
  });

  it('skips the checks whose path is not set, with a log line and no event', async () => {
    const { events, lines, summary } = await run(healthyProbes(), {
      ...CONFIG,
      dataVolumePath: null,
      backupMarkerPath: null,
      tlsCertificatePath: null,
    });

    expect(events).toEqual([]);
    expect(summary).toEqual({ problems: 0, skipped: 3, failed: 0 });
    expect(
      lines.filter((line) => line.msg === 'operations check skipped').map((line) => line.check),
    ).toEqual(['disk-data', 'backup', 'certificate']);
  });

  it('reports a check that fails as check-failed and still runs the others', async () => {
    const { events, summary } = await run(
      healthyProbes({
        queues: () => Promise.reject(new Error('Redis is down')),
        failedBuildsSince: () => Promise.resolve(4),
      }),
    );

    expect(summary).toEqual({ problems: 1, skipped: 0, failed: 1 });
    expect(events).toEqual([
      {
        name: OPERATIONS_EVENTS.checkFailed,
        context: {
          level: 'error',
          groupBy: ['queues'],
          tags: { check: 'queues' },
          extra: { reason: 'Redis is down' },
        },
      },
      expect.objectContaining({ name: OPERATIONS_EVENTS.failedBuilds }),
    ]);
  });
});
