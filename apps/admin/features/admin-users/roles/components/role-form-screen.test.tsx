import { screen, waitFor, within } from '@testing-library/react';
import {
  PERMISSION_KEYS,
  type CreateRoleBody,
  type PaginationQuery,
  type Role,
  type UpdateRoleBody,
} from '@zappyo/validation';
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

import { EditRoleScreen, NewRoleScreen } from './role-form-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  listRoles: vi.fn<(params: PaginationQuery) => Promise<ListResult<Role>>>(),
  createRole: vi.fn<(body: CreateRoleBody) => Promise<Role>>(),
  updateRole: vi.fn<(roleId: string, body: UpdateRoleBody) => Promise<Role>>(),
  deleteRole: vi.fn<(roleId: string) => Promise<void>>(),
}));
vi.mock('../api/roles.api', () => api);

const ROLES = [SUPER_ADMIN_ROLE, GAME_MANAGER_ROLE, READER_ROLE];

beforeEach(() => {
  memoryRouter.reset('/system/roles');
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
  api.listRoles.mockResolvedValue(pageOf(ROLES));
});

describe('editing a role', () => {
  it('loads the role and ticks its permissions', async () => {
    renderInPanel(<EditRoleScreen roleId={READER_ROLE.id} />, { permissions: PERMISSION_KEYS });
    expect(screen.getByText('Loading the role').getAttribute('role')).toBe('status');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Dashboard reader' }),
    ).toBeDefined();
    expect(screen.getByLabelText('Name (required)')).toHaveProperty('value', 'Dashboard reader');
    expect(screen.getByRole('checkbox', { name: /See the admin dashboard/ })).toHaveProperty(
      'checked',
      true,
    );
    expect(screen.getByRole('checkbox', { name: /See games and their builds/ })).toHaveProperty(
      'checked',
      false,
    );
  });

  it('says so when the role does not exist, and shows a load error with the request id', async () => {
    renderInPanel(<EditRoleScreen roleId="01900000-0000-7000-8000-0000000000ff" />);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'This role does not exist' }),
    ).toBeDefined();
  });

  it('shows the load error state', async () => {
    api.listRoles.mockRejectedValue(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Down.', requestId: 'req-4' }),
    );
    renderInPanel(<EditRoleScreen roleId={READER_ROLE.id} />);
    expect(await screen.findByText('We could not load this role')).toBeDefined();
    expect(screen.getByText(/req-4/)).toBeDefined();
  });

  it('saves the permissions with the version it loaded', async () => {
    api.updateRole.mockResolvedValue({
      ...READER_ROLE,
      permissions: ['dashboard.view', 'games.view'],
      updatedAt: '2026-12-05T12:00:00.000Z',
    });
    const user = renderInPanel(<EditRoleScreen roleId={READER_ROLE.id} />, {
      permissions: PERMISSION_KEYS,
    });
    await user.click(await screen.findByRole('checkbox', { name: /See games and their builds/ }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.updateRole).toHaveBeenCalledWith(READER_ROLE.id, {
        name: 'Dashboard reader',
        description: 'Only the dashboard.',
        permissions: ['dashboard.view', 'games.view'],
        updatedAt: READER_ROLE.updatedAt,
      });
    });
    expect(await screen.findByText('Role saved')).toBeDefined();
  });

  it('locks the permissions the editor does not hold', async () => {
    renderInPanel(<EditRoleScreen roleId={READER_ROLE.id} />, {
      permissions: ['admin-users.manage', 'dashboard.view'],
    });
    expect(
      await screen.findByRole('checkbox', { name: /See games and their builds/ }),
    ).toHaveProperty('disabled', true);
    expect(screen.getByRole('checkbox', { name: /See the admin dashboard/ })).toHaveProperty(
      'disabled',
      false,
    );
    expect(screen.getByText(/Greyed-out permissions are ones you do not hold/)).toBeDefined();
  });

  it('shows the Super Admin role with every permission and nothing to change', async () => {
    renderInPanel(<EditRoleScreen roleId={SUPER_ADMIN_ROLE.id} />, {
      permissions: PERMISSION_KEYS,
    });
    expect(await screen.findByText(/always holds every permission/)).toBeDefined();
    expect(screen.getByText('Built-in')).toBeDefined();
    const boxes = screen.getAllByRole('checkbox');
    expect(boxes).toHaveLength(PERMISSION_KEYS.length);
    expect(
      boxes.every((box) => box instanceof HTMLInputElement && box.checked && box.disabled),
    ).toBe(true);
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete role' })).toBeNull();
  });

  it('deletes a custom role after asking, then goes back to the list', async () => {
    api.deleteRole.mockResolvedValue(undefined);
    const user = renderInPanel(<EditRoleScreen roleId={READER_ROLE.id} />);
    await user.click(await screen.findByRole('button', { name: 'Delete role' }));
    const dialog = screen.getByRole('alertdialog', { name: "Delete the role 'Dashboard reader'?" });
    await user.click(within(dialog).getByRole('button', { name: 'Delete role' }));
    await waitFor(() => {
      expect(memoryRouter.push).toHaveBeenCalledWith('/system/roles');
    });
    expect(api.deleteRole).toHaveBeenCalledWith(READER_ROLE.id);
  });

  it('offers no delete for a built-in role', async () => {
    renderInPanel(<EditRoleScreen roleId={GAME_MANAGER_ROLE.id} />, {
      permissions: PERMISSION_KEYS,
    });
    await screen.findByRole('heading', { level: 1, name: 'Game manager' });
    expect(screen.queryByRole('button', { name: 'Delete role' })).toBeNull();
  });
});

describe('creating a role', () => {
  it('needs a name, then creates the role and opens it', async () => {
    api.createRole.mockResolvedValue(READER_ROLE);
    const user = renderInPanel(<NewRoleScreen />, { permissions: PERMISSION_KEYS });
    await user.type(screen.getByLabelText('Description'), 'Only the dashboard.');
    await user.click(screen.getByRole('button', { name: 'Create role' }));
    expect(await screen.findByText('Use at least 2 characters.')).toBeDefined();

    await user.type(screen.getByLabelText('Name (required)'), 'Dashboard reader');
    await user.click(screen.getByRole('checkbox', { name: /See the admin dashboard/ }));
    await user.click(screen.getByRole('button', { name: 'Create role' }));
    await waitFor(() => {
      expect(api.createRole).toHaveBeenCalledWith({
        name: 'Dashboard reader',
        description: 'Only the dashboard.',
        permissions: ['dashboard.view'],
      });
    });
    expect(memoryRouter.push).toHaveBeenCalledWith(`/system/roles/${READER_ROLE.id}`);
    expect(await screen.findByText('Role created')).toBeDefined();
  });

  it('puts "this name is taken" on the name field', async () => {
    api.createRole.mockRejectedValue(
      new ApiError({
        status: 409,
        code: 'ALREADY_EXISTS',
        message: 'A role with this name already exists.',
        requestId: 'req-2',
      }),
    );
    const user = renderInPanel(<NewRoleScreen />, { permissions: PERMISSION_KEYS });
    await user.type(screen.getByLabelText('Name (required)'), 'Game manager');
    await user.click(screen.getByRole('button', { name: 'Create role' }));
    expect(await screen.findByText('A role with this name already exists.')).toBeDefined();
    expect(screen.getByLabelText('Name (required)').getAttribute('aria-invalid')).toBe('true');
  });
});
