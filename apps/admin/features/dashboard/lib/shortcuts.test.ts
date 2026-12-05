import { PERMISSION_KEYS } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { NAVIGATION } from '@/lib/navigation';

import { shortcutsFor } from './shortcuts';

function labels(permissions: Parameters<typeof shortcutsFor>[0]): string[] {
  return shortcutsFor(permissions).map((shortcut) => shortcut.label);
}

describe('shortcutsFor', () => {
  it('gives an admin with every permission every section but the dashboard, then My account', () => {
    const sections = NAVIGATION.flatMap((group) => group.items)
      .map((item) => item.label)
      .filter((label) => label !== 'Dashboard');
    expect(labels(PERMISSION_KEYS)).toEqual([...sections, 'My account']);
  });

  it('follows the permissions, like the sidebar', () => {
    expect(labels(['dashboard.view'])).toEqual(['My account']);
    expect(labels(['dashboard.view', 'admin-users.manage'])).toEqual([
      'Admin users',
      'Roles',
      'My account',
    ]);
  });

  it('always offers My account, even with no permission', () => {
    expect(shortcutsFor([])).toEqual([
      expect.objectContaining({ label: 'My account', href: '/account' }),
    ]);
  });

  it('gives every card a description', () => {
    for (const shortcut of shortcutsFor(PERMISSION_KEYS)) {
      expect(shortcut.description.length).toBeGreaterThan(10);
    }
  });
});
