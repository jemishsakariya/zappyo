import { describe, expect, it } from 'vitest';

import { hashIdempotentRequest } from './idempotency.js';

describe('hashIdempotentRequest', () => {
  it('is the same whatever the order of the keys', () => {
    expect(hashIdempotentRequest({ slug: 'a' }, { name: 'Asha', nested: { b: 1, a: 2 } })).toBe(
      hashIdempotentRequest({ slug: 'a' }, { nested: { a: 2, b: 1 }, name: 'Asha' }),
    );
  });

  it('leaves the bot-check token out, which is new on every try', () => {
    expect(hashIdempotentRequest({}, { name: 'Asha', botCheckToken: 'one' })).toBe(
      hashIdempotentRequest({}, { name: 'Asha', botCheckToken: 'two' }),
    );
  });

  it('changes with the body or the route parameters', () => {
    const base = hashIdempotentRequest({ slug: 'a' }, { name: 'Asha' });
    expect(hashIdempotentRequest({ slug: 'a' }, { name: 'Ravi' })).not.toBe(base);
    expect(hashIdempotentRequest({ slug: 'b' }, { name: 'Asha' })).not.toBe(base);
    expect(hashIdempotentRequest({ slug: 'a' }, { name: ['Asha'] })).not.toBe(base);
  });
});
