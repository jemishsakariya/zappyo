import { describe, expect, it } from 'vitest';

import { attemptFor, newIdempotencyKey } from './idempotency-key';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('attemptFor', () => {
  it('makes a new key for the first send', () => {
    const attempt = attemptFor(null, { name: 'Ada' }, () => 'key-1');
    expect(attempt.key).toBe('key-1');
  });

  it('keeps the key while the same data is sent again, whatever the bot-check token', () => {
    const first = attemptFor(null, { name: 'Ada', botCheckToken: 'one' }, () => 'key-1');
    const retry = attemptFor(first, { botCheckToken: 'two', name: 'Ada' }, () => 'key-2');
    expect(retry.key).toBe('key-1');
  });

  it('makes a new key when the data changed', () => {
    const first = attemptFor(null, { name: 'Ada' }, () => 'key-1');
    expect(attemptFor(first, { name: 'Ada L.' }, () => 'key-2').key).toBe('key-2');
  });
});

describe('newIdempotencyKey', () => {
  it('is a random UUID, as the API requires', () => {
    const key = newIdempotencyKey();
    expect(key).toMatch(UUID);
    expect(newIdempotencyKey()).not.toBe(key);
  });
});
