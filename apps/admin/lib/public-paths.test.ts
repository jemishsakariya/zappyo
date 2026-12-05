import { describe, expect, it } from 'vitest';

import { isPublicPath } from './public-paths';

describe('isPublicPath', () => {
  it.each(['/login', '/login/', '/login/two-factor', '/forgot-password', '/reset-password'])(
    'lets %s through without a session',
    (path) => {
      expect(isPublicPath(path)).toBe(true);
    },
  );

  it.each(['/robots.txt', '/internal/health'])('lets %s through for robots and checks', (path) => {
    expect(isPublicPath(path)).toBe(true);
  });

  it.each([
    '/',
    '/account',
    '/account/two-factor',
    '/system/admin-users',
    '/login-page',
    '/loginx',
  ])('needs a session for %s', (path) => {
    expect(isPublicPath(path)).toBe(false);
  });
});
