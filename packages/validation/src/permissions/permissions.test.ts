import { describe, expect, it } from 'vitest';

import {
  defaultPermissionsOf,
  PERMISSION_KEYS,
  PermissionKeySchema,
  PERMISSIONS,
  SUPER_ADMIN_ROLE_KEY,
  SYSTEM_ROLES,
} from './permissions.js';

/** The role table from kyp/backend/auth-and-permissions.md section 10, column by column. */
const ROLE_TABLE: Record<string, number> = {
  'super-admin': 31,
  administrator: 30,
  'game-manager': 18,
  'content-manager': 10,
  'seo-manager': 7,
  'advertising-manager': 6,
  'submission-reviewer': 6,
  'analytics-viewer': 4,
};

describe('permissions', () => {
  it('has 31 unique keys written resource.action', () => {
    expect(PERMISSION_KEYS).toHaveLength(31);
    expect(new Set(PERMISSION_KEYS).size).toBe(31);
    for (const permission of PERMISSIONS) {
      expect(permission.key).toMatch(/^[a-z-]+\.[a-z]+$/);
    }
  });

  it('accepts only known keys', () => {
    expect(PermissionKeySchema.safeParse('games.publish').success).toBe(true);
    expect(PermissionKeySchema.safeParse('games.fly').success).toBe(false);
  });
});

describe('system roles', () => {
  it('are the eight built-in roles with the documented number of permissions', () => {
    const sizes = Object.fromEntries(
      SYSTEM_ROLES.map((role) => [role.key, defaultPermissionsOf(role).length]),
    );

    expect(sizes).toEqual(ROLE_TABLE);
  });

  it('give every role the dashboard and games.view, and only Super Admin manages admin users', () => {
    for (const role of SYSTEM_ROLES) {
      const permissions = defaultPermissionsOf(role);
      expect(permissions).toContain('dashboard.view');
      expect(permissions).toContain('games.view');
      expect(permissions.includes('admin-users.manage')).toBe(role.key === SUPER_ADMIN_ROLE_KEY);
    }
  });

  it('list no permission twice', () => {
    for (const role of SYSTEM_ROLES) {
      const permissions = defaultPermissionsOf(role);
      expect(new Set(permissions).size).toBe(permissions.length);
    }
  });
});
