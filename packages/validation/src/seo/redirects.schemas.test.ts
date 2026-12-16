import { describe, expect, it } from 'vitest';

import {
  CreateRedirectBodySchema,
  normalizeRedirectPath,
  RedirectPathSchema,
  ResolveRedirectQuerySchema,
} from './redirects.schemas.js';

describe('redirect paths', () => {
  it.each([
    ['/Old-Page/', '/old-page'],
    ['  /games//car-racing  ', '/games/car-racing'],
    ['/', '/'],
    ['/a%20b', '/a%20b'],
  ])('normalises %s to %s', (input, output) => {
    expect(normalizeRedirectPath(input)).toBe(output);
    expect(RedirectPathSchema.parse(input)).toBe(output);
  });

  it('folds repeated slashes, though a path that starts with two is refused as an address', () => {
    expect(normalizeRedirectPath('///')).toBe('/');
    expect(RedirectPathSchema.safeParse('///').success).toBe(false);
  });

  it.each([
    ['https://zappyo.games/old', 'full address'],
    ['//evil.example/x', 'protocol-relative address'],
    ['old-page', 'no leading slash'],
    ['/search?q=x', 'a query'],
    ['/page#part', 'a fragment'],
    ['/a b', 'a space'],
    ['/<script>', 'markup'],
    [`/${'a'.repeat(500)}`, 'too long'],
  ])('refuses %s (%s)', (input) => {
    expect(RedirectPathSchema.safeParse(input).success).toBe(false);
  });

  it('defaults to a permanent redirect and refuses other codes and extra fields', () => {
    expect(CreateRedirectBodySchema.parse({ fromPath: '/a', toPath: '/b' }).statusCode).toBe(301);
    expect(
      CreateRedirectBodySchema.safeParse({ fromPath: '/a', toPath: '/b', statusCode: 307 }).success,
    ).toBe(false);
    expect(
      CreateRedirectBodySchema.safeParse({ fromPath: '/a', toPath: '/b', isAutomatic: true })
        .success,
    ).toBe(false);
  });

  it('normalises the path the website asks about', () => {
    expect(ResolveRedirectQuerySchema.parse({ path: '/Old/' }).path).toBe('/old');
  });
});
