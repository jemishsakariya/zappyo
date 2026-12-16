/**
 * `requeue-stuck-submission-scans` (kyp/backend/jobs-and-worker.md, maintenance queue), every 5 minutes
 * (P6-BE-06). A submission's scan jobs are added after its move to `SCANNING` commits, and each scan asks
 * the API to finish the submission. If adding a job or the finish call failed, the submission would wait
 * for ever. The API queues the lost scans again and finishes the submissions whose files are all scanned;
 * the scan job's stable id means a file whose job still runs is not scanned twice (decision BE-0010).
 */
import { REQUEUE_STUCK_SUBMISSION_SCANS } from '@zappyo/validation';

import { defineJob } from '../common/define-job.js';

export const requeueStuckSubmissionScansJob = defineJob(
  REQUEUE_STUCK_SUBMISSION_SCANS,
  async (_payload, { internalApi, logger, signal }) => {
    const { requeuedFiles, finishedSubmissions } =
      await internalApi.requeueStuckSubmissionScans(signal);
    logger.info(
      { requeued: requeuedFiles.length, finished: finishedSubmissions.length },
      'stuck submission scans checked',
    );
  },
);
