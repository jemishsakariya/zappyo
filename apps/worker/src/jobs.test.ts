import {
  CHECK_EXTERNAL_URL,
  CHECK_EXTERNAL_URLS,
  CLEANUP_EXPIRED_SESSIONS,
  DISABLE_GAME_ORIGIN,
  PUBLISH_SCHEDULED_CONTENT,
} from '@zappyo/validation';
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

  it('publishes scheduled games every minute', () => {
    const publish = SCHEDULES.find((schedule) => schedule.spec === PUBLISH_SCHEDULED_CONTENT);
    expect(publish?.pattern).toBe('* * * * *');
  });

  it('rechecks external game URLs daily at 05:00, one job per game', () => {
    const fanOut = SCHEDULES.find((schedule) => schedule.spec === CHECK_EXTERNAL_URLS);
    expect(fanOut?.pattern).toBe('0 5 * * *');
    expect(JOBS.map((job) => job.spec)).toContain(CHECK_EXTERNAL_URL);
  });

  it('runs the purge an emergency disable queues', () => {
    expect(JOBS.map((job) => job.spec)).toContain(DISABLE_GAME_ORIGIN);
  });
});
