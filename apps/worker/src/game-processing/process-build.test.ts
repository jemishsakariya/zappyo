import { StorageError } from '@zappyo/storage';
import { describe, expect, it } from 'vitest';

import { JobTimeoutError } from '../common/define-job.js';
import { ScannerUnavailableError } from '../security-scanning/clamav-client.js';

import { finalFailureOf, STAGE_PROGRESS } from './process-build.job.js';
import { STAGES } from './work-folder.js';

describe('finalFailureOf', () => {
  it('names the service that was down', () => {
    expect(finalFailureOf(new ScannerUnavailableError('down')).code).toBe('SCAN_UNAVAILABLE');
    expect(finalFailureOf(new StorageError('UNAVAILABLE', 'down')).code).toBe(
      'STORAGE_UNAVAILABLE',
    );
  });

  it('names a timeout', () => {
    expect(finalFailureOf(new JobTimeoutError('process-build', 1_000)).code).toBe(
      'PROCESSING_TIMEOUT',
    );
  });

  it('gives anything else PROCESSING_ERROR, with a message for the admin', () => {
    const result = finalFailureOf(new Error('surprise'));
    expect(result.code).toBe('PROCESSING_ERROR');
    expect(result.message).toMatch(/retry/iu);
    expect(finalFailureOf('not an error').code).toBe('PROCESSING_ERROR');
  });
});

describe('STAGE_PROGRESS', () => {
  it('grows with every stage and stays below 100 until the build is ready', () => {
    const figures = STAGES.map((stage) => STAGE_PROGRESS[stage]);
    expect(figures).toEqual([...figures].sort((a, b) => a - b));
    expect(new Set(figures).size).toBe(figures.length);
    expect(Math.max(...figures)).toBeLessThan(100);
  });
});
