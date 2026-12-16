import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { delay, withTimeout } from './timeout.js';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('withTimeout', () => {
  it('resolves with the work when it finishes in time', async () => {
    await expect(withTimeout(Promise.resolve('done'), 100, () => 'late')).resolves.toBe('done');
  });

  it('resolves with the timeout value when the work hangs', async () => {
    const result = withTimeout(new Promise<string>(() => undefined), 100, () => 'timeout');
    await vi.advanceTimersByTimeAsync(100);
    await expect(result).resolves.toBe('timeout');
  });

  it('ignores a value that comes after the timeout', async () => {
    let finish: (value: string) => void = () => undefined;
    const work = new Promise<string>((resolve) => {
      finish = resolve;
    });
    const result = withTimeout(work, 100, () => 'timeout');
    await vi.advanceTimersByTimeAsync(100);
    finish('late');
    await expect(result).resolves.toBe('timeout');
  });

  it('passes a rejection on as an Error, and a late rejection is ignored', async () => {
    await expect(withTimeout(Promise.reject(new Error('broken')), 100, () => 1)).rejects.toThrow(
      'broken',
    );
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- a provider may reject with anything
    await expect(withTimeout(Promise.reject('text'), 100, () => 1)).rejects.toThrow('text');

    let fail: (reason: Error) => void = () => undefined;
    const work = new Promise<number>((_resolve, reject) => {
      fail = reject;
    });
    const result = withTimeout(work, 100, () => 2);
    await vi.advanceTimersByTimeAsync(100);
    fail(new Error('late'));
    await expect(result).resolves.toBe(2);
  });

  it('cancels its timer once the work is done', async () => {
    await withTimeout(Promise.resolve(1), 100, () => 2);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('delay', () => {
  it('waits the given time', async () => {
    let isDone = false;
    void delay(50).then(() => {
      isDone = true;
    });
    await vi.advanceTimersByTimeAsync(49);
    expect(isDone).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(isDone).toBe(true);
  });
});
