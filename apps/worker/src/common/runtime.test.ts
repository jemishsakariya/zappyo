import { UnrecoverableError } from 'bullmq';
import { describe, expect, it } from 'vitest';

import { isFinalFailure } from './runtime.js';

describe('isFinalFailure', () => {
  it('is final after the last attempt, not before', () => {
    const error = new Error('SMTP is down');

    expect(isFinalFailure({ attemptsMade: 2, opts: { attempts: 3 } }, error)).toBe(false);
    expect(isFinalFailure({ attemptsMade: 3, opts: { attempts: 3 } }, error)).toBe(true);
    expect(isFinalFailure({ attemptsMade: 1, opts: {} }, error)).toBe(true);
  });

  it('is final at once for an error BullMQ never retries', () => {
    const error = new UnrecoverableError('Invalid payload for job send-email.');

    expect(isFinalFailure({ attemptsMade: 1, opts: { attempts: 5 } }, error)).toBe(true);
  });
});
