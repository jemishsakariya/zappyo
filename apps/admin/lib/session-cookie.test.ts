import { describe, expect, it } from 'vitest';

import { adminSessionCookieName } from './session-cookie';

describe('adminSessionCookieName', () => {
  it('uses the __Host- prefix over https only, like the API', () => {
    expect(adminSessionCookieName('https://admin.zappyo.games')).toBe('__Host-zappyo_admin');
    expect(adminSessionCookieName('http://localhost:3001')).toBe('zappyo_admin');
  });
});
