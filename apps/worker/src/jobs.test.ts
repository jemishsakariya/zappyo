import {
  BUILD_SEO_REPORTS,
  COMPUTE_TRENDING,
  FINALISE_DAILY_STATISTICS,
  FLUSH_EVENT_BUFFER,
  PURGE_OLD_ANALYTICS_EVENTS,
  ROLLUP_DAILY_STATISTICS,
  CHECK_EXTERNAL_URL,
  CHECK_EXTERNAL_URLS,
  CHECK_OPERATIONS_HEALTH,
  APPLY_BUILD_HEADERS,
  CLEANUP_EXPIRED_SESSIONS,
  CLEANUP_TEMP_FILES,
  CLEANUP_UPLOAD_SESSIONS,
  DELETE_BUILD_FILES,
  DISABLE_GAME_ORIGIN,
  EXPIRE_SUBMISSIONS,
  MEASURE_STORAGE_USAGE,
  PUBLISH_SCHEDULED_CONTENT,
  PURGE_INACTIVE_BUILDS,
  PURGE_OLD_INBOX_ITEMS,
  PURGE_SOFT_DELETED,
  PURGE_SUBMISSION_FILES,
  REQUEUE_STUCK_BUILDS,
  REQUEUE_STUCK_SUBMISSION_SCANS,
  SCAN_SUBMISSION_FILE,
} from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { JOBS, repeatableJobNamed, SCHEDULES } from './jobs.js';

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

  it('builds the SEO reports daily at 05:30', () => {
    const build = SCHEDULES.find((schedule) => schedule.spec === BUILD_SEO_REPORTS);
    expect(build?.pattern).toBe('30 5 * * *');
  });

  it('runs the purge an emergency disable queues', () => {
    expect(JOBS.map((job) => job.spec)).toContain(DISABLE_GAME_ORIGIN);
  });

  it('runs the build housekeeping jobs on their schedules', () => {
    const patternOf = (spec: unknown) =>
      SCHEDULES.find((schedule) => schedule.spec === spec)?.pattern;
    expect(patternOf(PURGE_INACTIVE_BUILDS)).toBe('30 3 * * *');
    expect(patternOf(REQUEUE_STUCK_BUILDS)).toBe('*/5 * * * *');
    expect(patternOf(CLEANUP_UPLOAD_SESSIONS)).toBe('15 * * * *');
    expect(patternOf(CLEANUP_TEMP_FILES)).toBe('45 * * * *');
    expect(JOBS.map((job) => job.spec)).toEqual(
      expect.arrayContaining([DELETE_BUILD_FILES, APPLY_BUILD_HEADERS]),
    );
  });

  it('runs the developer submission jobs on their schedules', () => {
    const patternOf = (spec: unknown) =>
      SCHEDULES.find((schedule) => schedule.spec === spec)?.pattern;
    expect(patternOf(EXPIRE_SUBMISSIONS)).toBe('20 * * * *');
    expect(patternOf(PURGE_SUBMISSION_FILES)).toBe('0 4 * * *');
    expect(patternOf(REQUEUE_STUCK_SUBMISSION_SCANS)).toBe('*/5 * * * *');
    expect(JOBS.map((job) => job.spec)).toContain(SCAN_SUBMISSION_FILE);
  });

  it('runs the analytics jobs on their schedules, all on the analytics queue', () => {
    const patternOf = (spec: unknown) =>
      SCHEDULES.find((schedule) => schedule.spec === spec)?.pattern;
    expect(patternOf(FLUSH_EVENT_BUFFER)).toBe('* * * * *');
    expect(patternOf(ROLLUP_DAILY_STATISTICS)).toBe('5 * * * *');
    expect(patternOf(FINALISE_DAILY_STATISTICS)).toBe('20 0 * * *');
    expect(patternOf(COMPUTE_TRENDING)).toBe('10,40 * * * *');
    expect(patternOf(PURGE_OLD_ANALYTICS_EVENTS)).toBe('30 4 * * *');
    for (const spec of [
      FLUSH_EVENT_BUFFER,
      ROLLUP_DAILY_STATISTICS,
      FINALISE_DAILY_STATISTICS,
      COMPUTE_TRENDING,
      PURGE_OLD_ANALYTICS_EVENTS,
    ]) {
      expect(spec.queue).toBe('analytics');
    }
  });

  it('runs the Phase 7 administration jobs daily, after the build retention purge', () => {
    const patternOf = (spec: unknown) =>
      SCHEDULES.find((schedule) => schedule.spec === spec)?.pattern;
    expect(patternOf(PURGE_SOFT_DELETED)).toBe('45 3 * * *');
    expect(patternOf(MEASURE_STORAGE_USAGE)).toBe('15 4 * * *');
    expect(patternOf(PURGE_OLD_INBOX_ITEMS)).toBe('45 4 * * *');
  });

  it('checks the operations health every 5 minutes on the maintenance queue, without retries', () => {
    const health = SCHEDULES.find((schedule) => schedule.spec === CHECK_OPERATIONS_HEALTH);
    expect(health?.pattern).toBe('*/5 * * * *');
    expect(CHECK_OPERATIONS_HEALTH.queue).toBe('maintenance');
    expect(CHECK_OPERATIONS_HEALTH.attempts).toBe(1);
    expect(repeatableJobNamed('check-operations-health')?.spec).toBe(CHECK_OPERATIONS_HEALTH);
  });

  it('lets run-job start only a repeatable job, by its name', () => {
    expect(repeatableJobNamed('compute-trending')?.spec).toBe(COMPUTE_TRENDING);
    expect(repeatableJobNamed('purge-old-inbox-items')?.spec).toBe(PURGE_OLD_INBOX_ITEMS);
    // A job with a payload of its own is only ever queued.
    expect(repeatableJobNamed(SCAN_SUBMISSION_FILE.name)).toBeNull();
    expect(repeatableJobNamed('no-such-job')).toBeNull();
    expect(repeatableJobNamed('')).toBeNull();
  });
});
