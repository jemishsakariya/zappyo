import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PERMISSIONS, PERMISSION_KEYS, type PermissionKey } from '@zappyo/validation';
import { describe, expect, it, vi } from 'vitest';

import { lockedPermissions } from '../lib/permission-groups';

import { PermissionMatrix } from './permission-matrix';

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

describe('PermissionMatrix', () => {
  it('shows every permission of the shared list, grouped by area', () => {
    render(<PermissionMatrix value={[]} onChange={vi.fn()} />);
    expect(screen.getAllByRole('checkbox')).toHaveLength(PERMISSION_KEYS.length);
    for (const { group, description } of PERMISSIONS) {
      const area = screen.getByRole('group', { name: new RegExp(`^${group} `) });
      expect(
        within(area).getByRole('checkbox', { name: new RegExp(escaped(description)) }),
      ).toBeDefined();
    }
  });

  it('counts the ticked permissions of each area', () => {
    render(<PermissionMatrix value={['games.view', 'games.edit']} onChange={vi.fn()} />);
    expect(screen.getByRole('group', { name: /^Games \(2 of \d+\)$/ })).toBeDefined();
  });

  it('ticks and unticks, keeping the order of the shared list', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn<(next: PermissionKey[]) => void>();
    render(<PermissionMatrix value={['games.edit']} onChange={onChange} />);
    await user.click(screen.getByRole('checkbox', { name: /See games and their builds/ }));
    expect(onChange).toHaveBeenLastCalledWith(['games.view', 'games.edit']);
    await user.click(screen.getByRole('checkbox', { name: /Edit game details/ }));
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it('locks the permissions the editor does not hold, with a note saying why', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn<(next: PermissionKey[]) => void>();
    render(
      <PermissionMatrix
        value={['games.view']}
        onChange={onChange}
        locked={lockedPermissions(['dashboard.view', 'admin-users.manage'])}
      />,
    );
    const locked = screen.getByRole('checkbox', { name: /See games and their builds/ });
    expect(locked).toHaveProperty('disabled', true);
    expect(locked).toHaveProperty('checked', true);
    const note = screen.getByText(/Greyed-out permissions are ones you do not hold/);
    expect(locked.getAttribute('aria-describedby')).toBe(note.id);
    expect(screen.getByRole('checkbox', { name: /See the admin dashboard/ })).toHaveProperty(
      'disabled',
      false,
    );
    await user.click(locked);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('only shows when there is nothing to change (the Super Admin role)', () => {
    render(<PermissionMatrix value={PERMISSION_KEYS} />);
    for (const box of screen.getAllByRole('checkbox')) {
      expect(box).toHaveProperty('disabled', true);
      expect(box).toHaveProperty('checked', true);
    }
    expect(screen.queryByText(/Greyed-out permissions/)).toBeNull();
  });
});
