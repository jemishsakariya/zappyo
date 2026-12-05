import { CLEANUP_EXPIRED_SESSIONS } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { JOBS, SCHEDULES } from './jobs.js';

describe('job registry', () => {
  it('has a job for every schedule', () => {
    const jobNames = new Set(JOBS.map((job) => job.spec.name));
    for (const schedule of SCHEDULES) {
      expect(jobNames).toContain(schedule.spec.name);
    }
  });

  it('runs cleanup-expired-sessions once a day', () => {
    const cleanup = SCHEDULES.find((schedule) => schedule.spec === CLEANUP_EXPIRED_SESSIONS);
    expect(cleanup?.pattern).toBe('0 3 * * *');
  });
});
