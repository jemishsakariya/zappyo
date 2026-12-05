import { describe, expect, it } from 'vitest';

import { waitFor } from './wait-for.js';

/** A fake clock that moves forward only when the code sleeps. */
function fakeTime() {
  let time = 0;
  return {
    now: () => time,
    sleep: (ms: number) => {
      time += ms;
      return Promise.resolve();
    },
  };
}

describe('waitFor', () => {
  it('returns as soon as the check passes', async () => {
    let calls = 0;
    const check = () => {
      calls += 1;
      return calls < 3 ? Promise.reject(new Error('connection refused')) : Promise.resolve();
    };

    await waitFor('PostgreSQL', check, { ...fakeTime(), intervalMs: 500 });

    expect(calls).toBe(3);
  });

  it('gives up after the time limit and names the service and the last reason', async () => {
    const check = () => Promise.reject(new Error('connection refused'));

    const waiting = waitFor('Valkey', check, {
      ...fakeTime(),
      timeoutMs: 5_000,
      intervalMs: 1_000,
    });

    await expect(waiting).rejects.toThrow(
      /^Valkey did not answer within 5 seconds: connection refused\./,
    );
  });
});
