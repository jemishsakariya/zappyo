/**
 * The checks of `check-operations-health` (P8-BE-12, decision BE-0041), apart from how the facts are read
 * (`OperationsProbes`), so each check is tested with fakes. A check finds problems, is skipped (with a log
 * line) when what it reads is not configured, or fails. Every problem is logged and sent to the error
 * tracker as a named event (`OPERATIONS_EVENTS`): Sentry's alert rules match these names. A check that
 * fails does not stop the others; it is reported as `operations.check-failed`.
 */
import type { ErrorMonitor, ReportTags } from '@zappyo/monitoring';
import type { QueueName } from '@zappyo/validation';
import type { Logger } from 'pino';

import type { OperationsConfig } from '../config/config.js';

/** The fixed names of the events this job sends. Alert rules and searches in Sentry use them. */
export const OPERATIONS_EVENTS = {
  queueBacklog: 'operations.queue-backlog',
  queueStalled: 'operations.queue-stalled',
  failedJobs: 'operations.failed-jobs',
  failedBuilds: 'operations.failed-builds',
  diskSpaceLow: 'operations.disk-space-low',
  backupStale: 'operations.backup-stale',
  certificateExpiring: 'operations.certificate-expiring',
  clamavSignaturesStale: 'operations.clamav-signatures-stale',
  checkFailed: 'operations.check-failed',
} as const;

export type OperationsEvent = (typeof OPERATIONS_EVENTS)[keyof typeof OPERATIONS_EVENTS];

/** One queue as the check sees it. */
export interface QueueHealth {
  queue: QueueName;
  /** Waiting and prioritised jobs. */
  waiting: number;
  isPaused: boolean;
  /** Since when the job that has waited longest has been waiting; `null` when none waits. */
  oldestWaitingSince: Date | null;
  /** Jobs of this queue that failed for good since the time asked (counted up to the limit asked). */
  failedSince: number;
}

/** How the checks read the system. `operations-probes.ts` has the real ones; tests pass fakes. */
export interface OperationsProbes {
  /** Every queue, with the failures since `since`, counting at most `failedLimit` of them. */
  queues(since: Date, failedLimit: number): Promise<QueueHealth[]>;
  /** Builds that ended `FAILED` since `since`. */
  failedBuildsSince(since: Date): Promise<number>;
  /** The free and total space of the disk that holds `path`. */
  diskSpace(path: string): Promise<{ freeBytes: number; totalBytes: number }>;
  /** When the file was last changed; `null` when it does not exist. */
  modifiedAt(path: string): Promise<Date | null>;
  /** When the PEM certificate in the file expires. */
  certificateExpiresAt(path: string): Promise<Date>;
  /** When ClamAV's loaded signatures were built; `null` when it loaded none. */
  clamavSignaturesBuiltAt(): Promise<Date | null>;
}

export interface Problem {
  event: OperationsEvent;
  /** For the log line. */
  message: string;
  /** Events with the same name and parts are one issue in Sentry (one per queue, one per disk). */
  groupBy?: string[];
  tags: ReportTags;
}

export type CheckOutcome = { problems: Problem[] } | { skipped: string };

export interface OperationsCheck {
  name: string;
  run(): Promise<CheckOutcome>;
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

const ok = (): CheckOutcome => ({ problems: [] });

function wholeUnits(milliseconds: number, unitMs: number): number {
  return Math.floor(milliseconds / unitMs);
}

export interface ChecksInput {
  config: OperationsConfig;
  /** The worker's temporary folder: its disk is always checked. */
  tempDir: string;
  probes: OperationsProbes;
  now: Date;
}

/** Every check of one run, in the order they run. */
export function operationsChecks({ config, tempDir, probes, now }: ChecksInput): OperationsCheck[] {
  const { thresholds } = config;
  const hourAgo = new Date(now.getTime() - HOUR_MS);

  const queues: OperationsCheck = {
    name: 'queues',
    async run() {
      const problems: Problem[] = [];
      for (const queue of await probes.queues(hourAgo, thresholds.failedJobsPerHour)) {
        if (queue.failedSince >= thresholds.failedJobsPerHour) {
          problems.push({
            event: OPERATIONS_EVENTS.failedJobs,
            message: 'jobs failed for good in the last hour',
            groupBy: [queue.queue],
            tags: { queue: queue.queue, failedLastHour: queue.failedSince },
          });
        }
        // A paused queue is paused on purpose; its waiting jobs are not a problem.
        if (queue.isPaused) {
          continue;
        }
        if (queue.waiting > thresholds.queueWaitingMax) {
          problems.push({
            event: OPERATIONS_EVENTS.queueBacklog,
            message: 'too many jobs are waiting',
            groupBy: [queue.queue],
            tags: { queue: queue.queue, waiting: queue.waiting },
          });
        }
        const waitedMs =
          queue.oldestWaitingSince === null
            ? 0
            : now.getTime() - queue.oldestWaitingSince.getTime();
        if (waitedMs > thresholds.oldestWaitingMinutes * MINUTE_MS) {
          problems.push({
            event: OPERATIONS_EVENTS.queueStalled,
            message: 'a job has waited too long',
            groupBy: [queue.queue],
            tags: { queue: queue.queue, oldestWaitingMinutes: wholeUnits(waitedMs, MINUTE_MS) },
          });
        }
      }
      return { problems };
    },
  };

  const failedBuilds: OperationsCheck = {
    name: 'failed-builds',
    async run() {
      const failed = await probes.failedBuildsSince(hourAgo);
      if (failed < thresholds.failedBuildsPerHour) {
        return ok();
      }
      return {
        problems: [
          {
            event: OPERATIONS_EVENTS.failedBuilds,
            message: 'builds failed in the last hour',
            tags: { failedLastHour: failed },
          },
        ],
      };
    },
  };

  function diskCheck(volume: 'temp' | 'data', path: string | null): OperationsCheck {
    return {
      name: `disk-${volume}`,
      async run() {
        if (path === null) {
          return { skipped: 'OPERATIONS_DATA_VOLUME_PATH is not set' };
        }
        const { freeBytes, totalBytes } = await probes.diskSpace(path);
        const freePercent = totalBytes === 0 ? 0 : Math.floor((freeBytes / totalBytes) * 100);
        if (freePercent >= thresholds.diskFreePercentMin) {
          return ok();
        }
        return {
          problems: [
            {
              event: OPERATIONS_EVENTS.diskSpaceLow,
              message: 'a disk is almost full',
              groupBy: [volume],
              tags: { volume, freePercent, freeMegabytes: wholeUnits(freeBytes, 1024 * 1024) },
            },
          ],
        };
      },
    };
  }

  const backup: OperationsCheck = {
    name: 'backup',
    async run() {
      if (config.backupMarkerPath === null) {
        return { skipped: 'OPERATIONS_BACKUP_MARKER_PATH is not set' };
      }
      const backedUpAt = await probes.modifiedAt(config.backupMarkerPath);
      const ageMs = backedUpAt === null ? null : now.getTime() - backedUpAt.getTime();
      if (ageMs !== null && ageMs <= thresholds.backupMaxAgeHours * HOUR_MS) {
        return ok();
      }
      return {
        problems: [
          {
            event: OPERATIONS_EVENTS.backupStale,
            message: 'the newest backup is too old, or there is none',
            tags: { ageHours: ageMs === null ? 'none' : wholeUnits(ageMs, HOUR_MS) },
          },
        ],
      };
    },
  };

  const certificate: OperationsCheck = {
    name: 'certificate',
    async run() {
      if (config.tlsCertificatePath === null) {
        return { skipped: 'OPERATIONS_TLS_CERTIFICATE_PATH is not set' };
      }
      const expiresAt = await probes.certificateExpiresAt(config.tlsCertificatePath);
      const leftMs = expiresAt.getTime() - now.getTime();
      if (leftMs > thresholds.certificateMinDays * DAY_MS) {
        return ok();
      }
      return {
        problems: [
          {
            event: OPERATIONS_EVENTS.certificateExpiring,
            message: 'the TLS certificate expires soon',
            tags: { daysLeft: wholeUnits(leftMs, DAY_MS), expiresAt: expiresAt.toISOString() },
          },
        ],
      };
    },
  };

  const clamavSignatures: OperationsCheck = {
    name: 'clamav-signatures',
    async run() {
      const builtAt = await probes.clamavSignaturesBuiltAt();
      const ageMs = builtAt === null ? null : now.getTime() - builtAt.getTime();
      if (ageMs !== null && ageMs <= thresholds.clamavSignaturesMaxAgeHours * HOUR_MS) {
        return ok();
      }
      return {
        problems: [
          {
            event: OPERATIONS_EVENTS.clamavSignaturesStale,
            message: 'the malware signatures are too old, or none are loaded',
            tags: { ageHours: ageMs === null ? 'none' : wholeUnits(ageMs, HOUR_MS) },
          },
        ],
      };
    },
  };

  return [
    queues,
    failedBuilds,
    diskCheck('temp', tempDir),
    diskCheck('data', config.dataVolumePath),
    backup,
    certificate,
    clamavSignatures,
  ];
}

export interface ChecksSummary {
  problems: number;
  skipped: number;
  failed: number;
}

/** Runs every check; logs and reports each problem, each skip (log only) and each failed check. */
export async function runOperationsChecks(
  checks: readonly OperationsCheck[],
  { logger, monitor }: { logger: Logger; monitor: ErrorMonitor },
): Promise<ChecksSummary> {
  const summary: ChecksSummary = { problems: 0, skipped: 0, failed: 0 };
  for (const check of checks) {
    let outcome: CheckOutcome;
    try {
      outcome = await check.run();
    } catch (error) {
      summary.failed += 1;
      logger.error({ err: error, check: check.name }, 'operations check failed');
      monitor.captureEvent(OPERATIONS_EVENTS.checkFailed, {
        level: 'error',
        groupBy: [check.name],
        tags: { check: check.name },
        extra: { reason: error instanceof Error ? error.message : String(error) },
      });
      continue;
    }
    if ('skipped' in outcome) {
      summary.skipped += 1;
      logger.info({ check: check.name, reason: outcome.skipped }, 'operations check skipped');
      continue;
    }
    for (const problem of outcome.problems) {
      summary.problems += 1;
      logger.warn({ check: check.name, event: problem.event, ...problem.tags }, problem.message);
      monitor.captureEvent(problem.event, {
        level: 'warning',
        ...(problem.groupBy === undefined ? {} : { groupBy: problem.groupBy }),
        tags: { check: check.name, ...problem.tags },
      });
    }
  }
  return summary;
}
