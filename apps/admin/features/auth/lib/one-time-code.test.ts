import { describe, expect, it } from 'vitest';

import { groupSecret, onlyDigits, recoveryCodesFile } from './one-time-code';

describe('onlyDigits', () => {
  it('keeps only the first six digits', () => {
    expect(onlyDigits('12a 3-45678')).toBe('123456');
    expect(onlyDigits('')).toBe('');
  });
});

describe('groupSecret', () => {
  it('splits the secret into groups of four', () => {
    expect(groupSecret('JBSWY3DPEHPK3PXP')).toBe('JBSW Y3DP EHPK 3PXP');
    expect(groupSecret('ABCDEF')).toBe('ABCD EF');
  });
});

describe('recoveryCodesFile', () => {
  it('puts one code on each line under a title', () => {
    expect(recoveryCodesFile(['aaaaa-bbbbb', 'ccccc-ddddd']).split('\n')).toEqual([
      'Zappyo Admin recovery codes',
      'Each code works once. Keep this file somewhere safe.',
      '',
      'aaaaa-bbbbb',
      'ccccc-ddddd',
      '',
    ]);
  });
});
