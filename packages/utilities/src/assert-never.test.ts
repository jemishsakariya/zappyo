import { describe, expect, it } from 'vitest';

import { assertNever } from './assert-never.js';

type Shape = 'circle' | 'square';

function describeShape(shape: Shape): string {
  switch (shape) {
    case 'circle':
      return 'round';
    case 'square':
      return 'four sides';
    default:
      return assertNever(shape);
  }
}

describe('assertNever', () => {
  it('is never reached for a handled value', () => {
    expect(describeShape('circle')).toBe('round');
  });

  it('throws with the value when an impossible value arrives at run time', () => {
    const unexpected: unknown = 'triangle';
    // The test forces an impossible value on purpose to prove the run-time guard.
    // eslint-disable-next-line @typescript-eslint/consistent-type-assertions
    expect(() => describeShape(unexpected as Shape)).toThrow('Unexpected value: "triangle"');
  });
});
