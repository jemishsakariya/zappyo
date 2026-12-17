import { SystemJobSchema } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { sampleFailedBuild, sampleJob } from '@/test/jobs-samples';

import {
  attemptsText,
  failureText,
  JOB_STATE_FILTER,
  JobsUrlSchema,
  jobNameLabel,
  mayRetryFromList,
  queueLabel,
} from './jobs';

describe('the jobs helpers', () => {
  it('name jobs and queues for people, and keep an unknown queue as it is', () => {
    expect(jobNameLabel('process-build')).toBe('Process build');
    expect(jobNameLabel('measure-storage-usage')).toBe('Measure storage usage');
    expect(queueLabel('game-processing')).toBe('Game processing');
    expect(queueLabel('later-queue')).toBe('later-queue');
  });

  it('count the tries', () => {
    expect(attemptsText({ attemptsMade: 0, maxAttempts: 3 })).toBe('Not tried yet');
    expect(attemptsText({ attemptsMade: 1, maxAttempts: 1 })).toBe('1 of 1 try');
    expect(attemptsText({ attemptsMade: 2, maxAttempts: 3 })).toBe('2 of 3 tries');
  });

  it('read the queue and state filters from the URL, refusing unknown values', () => {
    expect(JobsUrlSchema.parse({ queue: 'email', state: 'FAILED' })).toMatchObject({
      page: 1,
      queue: 'email',
      state: 'FAILED',
    });
    expect(JobsUrlSchema.safeParse({ state: 'BURNING' }).success).toBe(false);
    expect(JOB_STATE_FILTER.options.map((option) => option.label)).toEqual([
      'Waiting',
      'Running',
      'Delayed',
      'Failed',
      'Completed',
    ]);
  });

  it('offer Retry only for a failed build that trying again can fix', () => {
    expect(mayRetryFromList(sampleFailedBuild())).toBe(true);
    expect(mayRetryFromList(sampleFailedBuild({ errorCode: null }))).toBe(true);
    expect(mayRetryFromList(sampleFailedBuild({ status: 'REJECTED' }))).toBe(false);
    expect(mayRetryFromList(sampleFailedBuild({ errorCode: 'MALWARE_DETECTED' }))).toBe(false);
    expect(mayRetryFromList(sampleFailedBuild({ errorCode: 'ENTRY_POINT_NOT_FOUND' }))).toBe(false);
    expect(mayRetryFromList(sampleFailedBuild({ errorCode: 'SOMETHING_NEW' }))).toBe(false);
  });

  it('explain a failure by its code, else by the stored message', () => {
    expect(failureText(sampleFailedBuild())).toBe(
      'The security scan could not be completed. Try again in a few minutes.',
    );
    expect(failureText(sampleFailedBuild({ errorCode: 'NEW_CODE' }))).toBe(
      'ClamAV did not answer.',
    );
    expect(failureText(sampleFailedBuild({ errorCode: null, errorMessage: null }))).toBe(
      'No reason was recorded.',
    );
  });

  it('keep a job to its named fields: a payload sent by mistake is dropped', () => {
    const parsed = SystemJobSchema.parse({
      ...sampleJob(),
      data: { resetLink: 'https://site.example.test/reset?token=secret' },
    });
    expect(Object.keys(parsed)).not.toContain('data');
    expect(JSON.stringify(parsed)).not.toContain('secret');
  });
});
