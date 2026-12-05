/** Jobs of the `maintenance` queue (kyp/backend/jobs-and-worker.md section 4). */
import { z } from 'zod';

import { defineJobSpec } from './job-spec.js';

const MINUTE_MS = 60_000;

/** Deletes sessions and sign-in tokens that ended or expired more than 30 days ago. Daily, 03:00 UTC. */
export const CLEANUP_EXPIRED_SESSIONS = defineJobSpec({
  name: 'cleanup-expired-sessions',
  queue: 'maintenance',
  payload: z.object({}),
  attempts: 3,
  backoff: { type: 'exponential', delayMs: MINUTE_MS },
  timeoutMs: 5 * MINUTE_MS,
});
