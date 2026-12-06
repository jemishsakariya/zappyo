import { MULTIPART_MAX_PARTS } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import {
  DEFAULT_PART_SIZE_BYTES,
  effectiveStatus,
  isCompletePartList,
  partPlanFor,
  permissionForPurpose,
} from './uploads.rules.js';

const MIB = 1024 * 1024;
const GIB = 1024 * MIB;

describe('partPlanFor', () => {
  it('uses one part for a small file and 16 MiB parts for a larger one', () => {
    expect(partPlanFor(1)).toEqual({ partSizeBytes: DEFAULT_PART_SIZE_BYTES, partCount: 1 });
    expect(partPlanFor(16 * MIB)).toEqual({ partSizeBytes: 16 * MIB, partCount: 1 });
    expect(partPlanFor(16 * MIB + 1)).toEqual({ partSizeBytes: 16 * MIB, partCount: 2 });
    expect(partPlanFor(GIB)).toEqual({ partSizeBytes: 16 * MIB, partCount: 64 });
  });

  it('grows the parts so a huge file fits in 10,000 of them, staying at most 64 MiB', () => {
    const plan = partPlanFor(20 * GIB);
    expect(plan.partCount).toBeLessThanOrEqual(MULTIPART_MAX_PARTS);
    expect(plan.partSizeBytes).toBeLessThanOrEqual(64 * MIB);
    expect(plan.partSizeBytes % MIB).toBe(0);
    expect(() => partPlanFor(700 * GIB)).toThrow(RangeError);
    expect(() => partPlanFor(0)).toThrow(RangeError);
  });
});

describe('permissionForPurpose', () => {
  it('asks builds.upload for a game build and media.manage for media', () => {
    expect(permissionForPurpose('GAME_BUILD')).toBe('builds.upload');
    expect(permissionForPurpose('MEDIA')).toBe('media.manage');
    expect(permissionForPurpose('SUBMISSION_FILE')).toBeNull();
  });
});

describe('effectiveStatus', () => {
  const now = new Date('2026-12-06T12:00:00Z');
  it('reports an open session past its expiry as EXPIRED', () => {
    expect(
      effectiveStatus({ status: 'OPEN', expiresAt: new Date('2026-12-06T13:00:00Z') }, now),
    ).toBe('OPEN');
    expect(effectiveStatus({ status: 'OPEN', expiresAt: now }, now)).toBe('EXPIRED');
    expect(
      effectiveStatus({ status: 'COMPLETED', expiresAt: new Date('2026-12-05T00:00:00Z') }, now),
    ).toBe('COMPLETED');
  });
});

describe('isCompletePartList', () => {
  it('needs every part from 1 to the count once', () => {
    expect(isCompletePartList([2, 1, 3], 3)).toBe(true);
    expect(isCompletePartList([1, 2], 3)).toBe(false);
    expect(isCompletePartList([1, 1, 2], 3)).toBe(false);
    expect(isCompletePartList([1, 2, 4], 3)).toBe(false);
  });
});
