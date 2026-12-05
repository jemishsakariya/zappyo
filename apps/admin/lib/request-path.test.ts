import { describe, expect, it } from 'vitest';

import { requestPathOf } from './request-path';

describe('requestPathOf', () => {
  it('keeps the path and the query', () => {
    expect(requestPathOf(new URL('http://localhost/games?page=2&q=block'))).toBe(
      '/games?page=2&q=block',
    );
    expect(requestPathOf(new URL('http://localhost/account'))).toBe('/account');
  });

  it("drops Next.js's _rsc marker", () => {
    expect(requestPathOf(new URL('http://localhost/games?_rsc=abc'))).toBe('/games');
    expect(requestPathOf(new URL('http://localhost/games?page=2&_rsc=abc'))).toBe('/games?page=2');
  });
});
