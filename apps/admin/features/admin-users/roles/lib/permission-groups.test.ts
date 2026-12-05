import { PERMISSION_KEYS } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { lockedPermissions, permissionGroups } from './permission-groups';

describe('permissionGroups', () => {
  it('holds every shared permission exactly once', () => {
    const keys = permissionGroups().flatMap((group) => group.permissions.map(({ key }) => key));
    expect(keys).toEqual([...PERMISSION_KEYS]);
  });

  it('keeps the areas in the order of the shared list, each named once', () => {
    const names = permissionGroups().map((group) => group.name);
    expect(names[0]).toBe('Dashboard');
    expect(names[1]).toBe('Games');
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('lockedPermissions', () => {
  it('locks what the admin does not hold', () => {
    const locked = lockedPermissions(['dashboard.view', 'admin-users.manage']);
    expect(locked.has('dashboard.view')).toBe(false);
    expect(locked.has('games.view')).toBe(true);
    expect(locked.size).toBe(PERMISSION_KEYS.length - 2);
  });

  it('locks nothing for a Super Admin, who holds every permission', () => {
    expect(lockedPermissions(PERMISSION_KEYS).size).toBe(0);
  });
});
