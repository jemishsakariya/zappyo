import { describe, expect, it } from 'vitest';

import { routes } from './routes';

describe('routes', () => {
  it('builds the sign-in paths with an encoded page to return to', () => {
    expect(routes.login()).toBe('/login');
    expect(routes.login('/')).toBe('/login');
    expect(routes.login('/system/admin-users?page=2')).toBe(
      '/login?next=%2Fsystem%2Fadmin-users%3Fpage%3D2',
    );
    expect(routes.loginTwoFactor('/account')).toBe('/login/two-factor?next=%2Faccount');
    expect(routes.accountTwoFactor()).toBe('/account/two-factor');
  });
});
