import { describe, expect, it } from 'vitest';

import { decisionFor, emailPreviewBodyOf, withCommonReason } from './decisions';

describe('decisions', () => {
  it('needs a message to request changes and a reason to reject, but approves without one', () => {
    expect(decisionFor('REQUEST_CHANGES', '   ').decision).toBeNull();
    expect(decisionFor('REJECT', '').problem).toBe('Give a reason.');
    expect(decisionFor('APPROVE', '').decision).toEqual({ decision: 'APPROVE', message: '' });
    expect(decisionFor('REJECT', '  Not ours. ').decision).toEqual({
      decision: 'REJECT',
      reason: 'Not ours.',
    });
  });

  it('refuses text over the limits the API sets', () => {
    expect(decisionFor('REJECT', 'x'.repeat(2_001)).problem).toBe('Use at most 2,000 characters.');
    expect(decisionFor('APPROVE', 'x'.repeat(5_001)).decision).toBeNull();
  });

  it('asks for an email preview only once the text can be sent', () => {
    expect(emailPreviewBodyOf('REJECT', '')).toBeNull();
    expect(emailPreviewBodyOf('REJECT', 'Too violent.')).toEqual({
      decision: 'REJECT',
      reason: 'Too violent.',
    });
    expect(emailPreviewBodyOf('APPROVE', '')).toEqual({ decision: 'APPROVE', message: '' });
    expect(emailPreviewBodyOf('REQUEST_CHANGES', 'Add sound.')).toEqual({
      decision: 'REQUEST_CHANGES',
      message: 'Add sound.',
    });
  });

  it('adds a common reason after what was written', () => {
    expect(withCommonReason('', 'Reason A.')).toBe('Reason A.');
    expect(withCommonReason('Mine.  ', 'Reason A.')).toBe('Mine.\nReason A.');
  });
});
