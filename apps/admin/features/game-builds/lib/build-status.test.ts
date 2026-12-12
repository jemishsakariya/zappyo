import { BUILD_ERROR_CODES, type BuildStatus } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import {
  BUILD_STEPS,
  canRetry,
  FAILURE_ADVICE,
  isFinalStatus,
  stepOf,
  workingText,
} from './build-status';

describe('the build status helpers', () => {
  it('treat only Ready, Failed and Rejected as final', () => {
    const final: BuildStatus[] = ['READY', 'FAILED', 'REJECTED'];
    const moving: BuildStatus[] = ['UPLOADING', 'QUEUED', 'SCANNING', 'PROCESSING'];
    expect(final.every(isFinalStatus)).toBe(true);
    expect(moving.some(isFinalStatus)).toBe(false);
  });

  it('place each status on its step', () => {
    expect(BUILD_STEPS).toEqual([
      'Uploaded',
      'Queued',
      'Security scan',
      'Processing files',
      'Ready',
    ]);
    expect(stepOf('UPLOADING', null)).toBe(0);
    expect(stepOf('QUEUED', null)).toBe(1);
    expect(stepOf('SCANNING', 'MALWARE_SCAN')).toBe(2);
    expect(stepOf('PROCESSING', 'EXTRACT')).toBe(3);
    expect(stepOf('READY', null)).toBe(4);
  });

  it('stop a failed build at the step of the stage it failed in', () => {
    expect(stepOf('FAILED', null)).toBe(1);
    expect(stepOf('FAILED', 'DOWNLOAD')).toBe(2);
    expect(stepOf('REJECTED', 'ARCHIVE_CHECK')).toBe(2);
    expect(stepOf('REJECTED', 'MALWARE_SCAN')).toBe(2);
    expect(stepOf('REJECTED', 'FILE_CHECK')).toBe(3);
    expect(stepOf('FAILED', 'DETECT')).toBe(3);
    expect(stepOf('FAILED', 'FINALIZE')).toBe(3);
  });

  it('say what a build on its way is doing', () => {
    expect(workingText('UPLOADING', null)).toBe('Uploading.');
    expect(workingText('QUEUED', null)).toBe('Waiting to be processed.');
    expect(workingText('QUEUED', 'EXTRACT')).toBe('Waiting to be processed.');
    expect(workingText('SCANNING', null)).toBe('Waiting to be processed.');
    expect(workingText('SCANNING', 'MALWARE_SCAN')).toBe(
      'Checking the files for problems: scanning for malware.',
    );
    expect(workingText('PROCESSING', 'STORE')).toBe('Storing the files.');
  });

  it('have advice for every failure', () => {
    for (const code of BUILD_ERROR_CODES) {
      expect(FAILURE_ADVICE[code]).toMatch(/\.$/);
    }
    expect(FAILURE_ADVICE.ENTRY_POINT_NOT_FOUND).toContain('start file');
  });

  it('offer Retry only for a failure that trying again can fix', () => {
    const retryable = BUILD_ERROR_CODES.filter((code) => canRetry('FAILED', code));
    expect(retryable).toEqual([
      'SCAN_UNAVAILABLE',
      'ENTRY_POINT_NOT_FOUND',
      'STORAGE_UNAVAILABLE',
      'CANCELLED',
      'PROCESSING_TIMEOUT',
      'PROCESSING_ERROR',
    ]);
    expect(canRetry('FAILED', null)).toBe(true);
  });

  it('never offer Retry for a rejected build, or one that has not failed', () => {
    for (const code of [...BUILD_ERROR_CODES, null]) {
      expect(canRetry('REJECTED', code)).toBe(false);
      expect(canRetry('READY', code)).toBe(false);
      expect(canRetry('PROCESSING', code)).toBe(false);
    }
  });
});
