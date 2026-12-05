import type { AdminCurrentSession } from '@zappyo/validation';

/** A full admin session as `GET /v1/admin/auth/session` answers it, for component and unit tests. */
export function sampleSession(overrides: Partial<AdminCurrentSession> = {}): AdminCurrentSession {
  return {
    admin: {
      id: '0190f0e8-7c3a-7d6e-9b1a-2b3c4d5e6f70',
      email: 'ada@zappyo.games',
      displayName: 'Ada',
    },
    state: 'ACTIVE',
    roles: [{ key: 'super-admin', name: 'Super Admin' }],
    permissions: ['games.view'],
    csrfToken: 'csrf-1',
    expiresAt: '2026-12-05T12:00:00.000Z',
    idleTimeoutSeconds: 7200,
    ...overrides,
  };
}
