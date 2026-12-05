import { describe, expect, it } from 'vitest';

import {
  adminStatusOf,
  listChanges,
  permissionsMissing,
  roleKeyFrom,
} from './admin-users.rules.js';

describe('admin user rules', () => {
  it('works out the account status', () => {
    expect(adminStatusOf({ isActive: true, passwordHash: null })).toBe('INVITED');
    expect(adminStatusOf({ isActive: true, passwordHash: 'h' })).toBe('ACTIVE');
    expect(adminStatusOf({ isActive: false, passwordHash: 'h' })).toBe('DISABLED');
    expect(adminStatusOf({ isActive: false, passwordHash: null })).toBe('DISABLED');
  });

  it('lists the permissions the actor lacks, once each, sorted', () => {
    expect(
      permissionsMissing(['games.view'], ['games.view', 'settings.manage', 'ads.view', 'ads.view']),
    ).toEqual(['ads.view', 'settings.manage']);
    expect(permissionsMissing(['games.view'], [])).toEqual([]);
  });

  it('lists what was added and removed', () => {
    expect(listChanges(['a', 'b'], ['b', 'c'])).toEqual({ added: ['c'], removed: ['a'] });
    expect(listChanges(['a'], ['a'])).toEqual({ added: [], removed: [] });
  });

  it('makes a role key from the name', () => {
    expect(roleKeyFrom('Blog Editors')).toBe('blog-editors');
    expect(roleKeyFrom('  Ünïcode & Co!  ')).toBe('unicode-and-co');
    expect(roleKeyFrom('!!!')).toBe('');
  });
});
