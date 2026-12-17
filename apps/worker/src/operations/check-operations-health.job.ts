/**
 * `check-operations-health` (P8-BE-12, decision BE-0041), every 5 minutes on the `maintenance` queue: runs
 * the operations checks (`operations-checks.ts`) and reports each problem to the error tracker under its
 * fixed name. Not retried: a check that fails is itself reported, and the next run is 5 minutes away.
 */
import { DISABLED_MONITOR } from '@zappyo/monitoring';
import { CHECK_OPERATIONS_HEALTH } from '@zappyo/validation';

import { defineJob } from '../common/define-job.js';
import { operationsChecks, runOperationsChecks } from './operations-checks.js';

export const checkOperationsHealthJob = defineJob(
  CHECK_OPERATIONS_HEALTH,
  async (_payload, { operations, monitor = DISABLED_MONITOR, tempDir, logger, now }) => {
    if (operations === undefined) {
      throw new Error('check-operations-health needs the operations probes (REDIS_URL).');
    }
    const checks = operationsChecks({
      config: operations.config,
      tempDir,
      probes: operations.probes,
      now: now(),
    });
    const summary = await runOperationsChecks(checks, { logger, monitor });
    logger.info(summary, 'operations checks done');
  },
);
