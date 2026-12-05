import type { AdminUser } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { adminUserActionsFor, rolesText } from './admin-user-actions';

const ACTIVE: AdminUser = {
  id: '01900000-0000-7000-8000-000000000001',
  email: 'ada@example.com',
  displayName: 'Ada',
  status: 'ACTIVE',
  isActive: true,
  isTwoFactorEnrolled: false,
  lockedUntil: null,
  lastLoginAt: null,
  roles: [
    { id: '01900000-0000-7000-8000-0000000000a1', key: 'super-admin', name: 'Super Admin' },
    { id: '01900000-0000-7000-8000-0000000000a2', key: 'game-manager', name: 'Game manager' },
  ],
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

function actionsOf(admin: AdminUser, isSelf = false): string[] {
  return adminUserActionsFor(admin, isSelf).map((spec) => spec.action);
}

describe('adminUserActionsFor', () => {
  it('offers nothing on your own account', () => {
    expect(actionsOf({ ...ACTIVE, isTwoFactorEnrolled: true }, true)).toEqual([]);
  });

  it('offers a reset link, signing out and disabling for an active admin', () => {
    expect(actionsOf(ACTIVE)).toEqual(['send-password-reset', 'end-sessions', 'disable']);
  });

  it('adds the two-factor reset only when two-factor is on', () => {
    expect(actionsOf({ ...ACTIVE, isTwoFactorEnrolled: true })).toEqual([
      'send-password-reset',
      'end-sessions',
      'reset-totp',
      'disable',
    ]);
  });

  it('offers a new invite to an invited admin, and enabling to a disabled one', () => {
    expect(actionsOf({ ...ACTIVE, status: 'INVITED' })).toEqual(['resend-invite', 'disable']);
    expect(actionsOf({ ...ACTIVE, status: 'DISABLED', isActive: false })).toEqual(['enable']);
  });

  it('asks before every action and marks the harmful ones', () => {
    for (const spec of adminUserActionsFor({ ...ACTIVE, isTwoFactorEnrolled: true }, false)) {
      expect(spec.confirm.title).toContain('Ada');
      expect(spec.destructive).toBe(spec.confirm.tone === 'danger');
    }
  });

  it('says in the disable question that one Super Admin must remain', () => {
    const disable = adminUserActionsFor(ACTIVE, false).find((spec) => spec.action === 'disable');
    expect(disable?.confirm.description).toContain('At least one active Super Admin');
  });
});

describe('rolesText', () => {
  it('lists the role names', () => {
    expect(rolesText(ACTIVE)).toBe('Super Admin, Game manager');
  });
});
