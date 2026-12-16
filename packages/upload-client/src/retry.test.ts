import { afterEach, describe, expect, it, vi } from 'vitest';

import { PartUploadError, UploadPausedError } from './errors.js';
import { isWorthRetrying, waitFor } from './retry.js';

afterEach(() => {
  vi.useRealTimers();
});

describe('waitFor', () => {
  it('resolves once the time has passed', async () => {
    vi.useFakeTimers();
    const waiting = waitFor(1_000, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(waiting).resolves.toBeUndefined();
  });

  it('stops early with the abort reason, or a plain AbortError', async () => {
    const paused = new AbortController();
    const waiting = waitFor(60_000, paused.signal);
    paused.abort(new UploadPausedError());
    await expect(waiting).rejects.toBeInstanceOf(UploadPausedError);

    const cancelled = new AbortController();
    const cancelledWait = waitFor(60_000, cancelled.signal);
    cancelled.abort('no reason given');
    await expect(cancelledWait).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('isWorthRetrying', () => {
  it('retries no answer, a timeout, too many requests and server errors only', () => {
    const statuses = [null, 408, 429, 500, 503, 400, 403, 404, 413];
    expect(statuses.map((status) => isWorthRetrying(new PartUploadError(status)))).toEqual([
      true,
      true,
      true,
      true,
      true,
      false,
      false,
      false,
      false,
    ]);
  });
});
