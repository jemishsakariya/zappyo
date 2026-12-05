import { screen, waitFor, within } from '@testing-library/react';
import type { PaginationQuery, Role } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/services/api-error';
import type { ListResult } from '@/services/api-client';
import {
  GAME_MANAGER_ROLE,
  pageOf,
  READER_ROLE,
  renderInPanel,
  SUPER_ADMIN_ROLE,
} from '@/test/admin-users-samples';
import { memoryRouter } from '@/test/memory-router';

import { RolesTable } from './roles-table';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const { listRoles, deleteRole } = vi.hoisted(() => ({
  listRoles: vi.fn<(params: PaginationQuery) => Promise<ListResult<Role>>>(),
  deleteRole: vi.fn<(roleId: string) => Promise<void>>(),
}));
vi.mock('../api/roles.api', () => ({ listRoles, deleteRole }));

beforeEach(() => {
  memoryRouter.reset('/system/roles');
  listRoles.mockReset();
  deleteRole.mockReset();
});

function rowOf(name: string): HTMLElement {
  const row = screen.getByRole('link', { name }).closest('tr');
  if (row === null) {
    throw new Error(`No row for ${name}.`);
  }
  return row;
}

describe('RolesTable', () => {
  it('loads, then lists the roles with their counts and marks the built-in ones', async () => {
    listRoles.mockResolvedValue(pageOf([SUPER_ADMIN_ROLE, GAME_MANAGER_ROLE, READER_ROLE]));
    renderInPanel(<RolesTable />);
    expect(screen.getByText('Loading the roles').getAttribute('role')).toBe('status');
    await screen.findByRole('link', { name: 'Game manager' });
    expect(within(rowOf('Game manager')).getByText('Built-in')).toBeDefined();
    const cells = within(rowOf('Game manager')).getAllByRole('cell');
    expect(cells.map((cell) => cell.textContent)).toEqual(expect.arrayContaining(['3', '2']));
    expect(within(rowOf('Dashboard reader')).queryByText('Built-in')).toBeNull();
    expect(rowOf('Dashboard reader').textContent).toContain('Only the dashboard.');
  });

  it('shows the error state, and the empty state', async () => {
    listRoles.mockRejectedValueOnce(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Down.', requestId: 'req-7' }),
    );
    renderInPanel(<RolesTable />);
    expect(await screen.findByText('We could not load the roles')).toBeDefined();
    expect(screen.getByText(/req-7/)).toBeDefined();
  });

  it('shows the empty state with a way to create a role', async () => {
    listRoles.mockResolvedValue(pageOf([]));
    renderInPanel(<RolesTable />);
    expect(await screen.findByText('No roles yet')).toBeDefined();
    expect(screen.getByRole('link', { name: 'New role' }).getAttribute('href')).toBe(
      '/system/roles/new',
    );
  });

  it('offers Delete only for custom roles, and shows a refusal in the dialog', async () => {
    listRoles.mockResolvedValue(pageOf([GAME_MANAGER_ROLE, READER_ROLE]));
    deleteRole.mockRejectedValueOnce(
      new ApiError({
        status: 409,
        code: 'ROLE_IN_USE',
        message: 'Admins still hold this role. Take it away from them first.',
        requestId: 'req-8',
      }),
    );
    deleteRole.mockResolvedValueOnce(undefined);
    const user = renderInPanel(<RolesTable />);
    await screen.findByRole('link', { name: 'Game manager' });

    await user.click(screen.getByRole('button', { name: 'Actions for Game manager' }));
    expect(screen.queryByRole('menuitem', { name: 'Delete' })).toBeNull();
    await user.keyboard('{Escape}');

    await user.click(screen.getByRole('button', { name: 'Actions for Dashboard reader' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
    const dialog = screen.getByRole('alertdialog', {
      name: "Delete the role 'Dashboard reader'?",
    });
    expect(dialog.textContent).toContain('Nobody holds it.');
    await user.click(within(dialog).getByRole('button', { name: 'Delete role' }));
    expect((await within(dialog).findByRole('alert')).textContent).toBe(
      'Admins still hold this role. Take it away from them first.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Delete role' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(deleteRole).toHaveBeenLastCalledWith(READER_ROLE.id);
    expect(await screen.findByText('Dashboard reader deleted')).toBeDefined();
  });
});
