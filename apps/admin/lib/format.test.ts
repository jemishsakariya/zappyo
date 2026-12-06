import { describe, expect, it } from 'vitest';

import { formatFileSize } from './format';

describe('formatFileSize', () => {
  it('counts small sizes in bytes', () => {
    expect(formatFileSize(0)).toBe('0 bytes');
    expect(formatFileSize(1)).toBe('1 byte');
    expect(formatFileSize(1023)).toBe('1023 bytes');
  });

  it('uses 1024s and at most one decimal', () => {
    expect(formatFileSize(1024)).toBe('1 KB');
    expect(formatFileSize(1536)).toBe('1.5 KB');
    expect(formatFileSize(50 * 1024 * 1024)).toBe('50 MB');
    expect(formatFileSize(1024 * 1024 * 1024 * 2.25)).toBe('2.3 GB');
    expect(formatFileSize(1024 ** 5)).toBe('1,024 TB');
  });

  it('moves to the next unit when rounding reaches it', () => {
    expect(formatFileSize(1024 * 1024 - 1)).toBe('1 MB');
    expect(formatFileSize(1023)).toBe('1023 bytes');
  });
});
