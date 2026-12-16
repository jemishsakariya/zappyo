/**
 * The worker's side of a scan (decision BE-0010: the worker calls the API for work that follows the API's
 * rules). `scan-submission-file` saves each file's result itself, then asks the API to finish the scan;
 * every five minutes the `requeue-stuck-submission-scans` sweep queues lost scans again and finishes
 * submissions whose finish call never arrived.
 */
import type { DatabaseClient } from '@zappyo/database';
import {
  SCAN_SUBMISSION_FILE,
  type RequeuedSubmissionScans,
  type SubmissionScanFinished,
} from '@zappyo/validation';
import type { Logger } from 'pino';

import { NotFoundError } from '../../common/errors/index.js';
import type { JobProducer } from '../../common/queues/job-producer.js';
import type { Clock } from '../../common/time/clock.js';
import type { SubmissionFlow } from './submission-flow.js';
import { findFinishedScans, findStuckScans } from './submissions.repository.js';

/** A scan untouched this long is taken as lost. A running scan saves its stage far more often. */
export const STUCK_SCAN_MS = 10 * 60 * 1000;

export interface SubmissionScansService {
  scanFinished(submissionId: string, requestId: string): Promise<SubmissionScanFinished>;
  requeueStuck(requestId: string): Promise<RequeuedSubmissionScans>;
}

export function createSubmissionScansService({
  database,
  flow,
  jobs,
  clock,
  logger,
}: {
  database: DatabaseClient;
  flow: SubmissionFlow;
  jobs: JobProducer;
  clock: Clock;
  logger: Logger;
}): SubmissionScansService {
  return {
    async scanFinished(submissionId, requestId) {
      const status = await flow.finishScan(submissionId, requestId);
      if (status === null) {
        throw new NotFoundError('NOT_FOUND', 'This submission does not exist.');
      }
      return { submissionId, status };
    },

    async requeueStuck(requestId) {
      const before = new Date(clock.now().getTime() - STUCK_SCAN_MS);
      const requeuedFiles: string[] = [];
      for (const file of await findStuckScans(database, before)) {
        try {
          await jobs.enqueue(
            SCAN_SUBMISSION_FILE,
            { fileId: file.id },
            { requestId, replaceFinished: true },
          );
          requeuedFiles.push(file.id);
        } catch (error) {
          logger.error({ err: error, fileId: file.id }, 'scan-submission-file could not be queued');
        }
      }
      const finishedSubmissions: string[] = [];
      for (const submissionId of await findFinishedScans(database, before)) {
        const status = await flow.finishScan(submissionId, requestId);
        if (status !== null && status !== 'SCANNING') {
          finishedSubmissions.push(submissionId);
        }
      }
      return { requeuedFiles, finishedSubmissions };
    },
  };
}
