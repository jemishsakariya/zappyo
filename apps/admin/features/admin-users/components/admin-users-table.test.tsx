import { screen, waitFor, within } from '@testing-library/react';
import type { AdminUser, ListAdminUsersQuery } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/services/api-error';
import type { ListResult } from '@/services/api-client';
import { memoryRouter } from '@/test/memory-router';

import type { AdminUserAction } from '../api/admin-users.api';
import { ME_ID, pageOf, renderInPanel, sampleAdmin } from '@/test/admin-users-samples';
import { AdminUsersTable } from './admin-users-table';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const { listAdminUsers, runAdminUserAction } = vi.hoisted(() => ({
  listAdminUsers: vi.fn<(params: ListAdminUsersQuery) => Promise<ListResult<AdminUser>>>(),
  runAdminUserAction: vi.fn<(id: string, action: AdminUserAction) => Promise<AdminUser>>(),
}));
vi.mock('../api/admin-users.api', () => ({ listAdminUsers, runAdminUserAction }));

const GRACE = sampleAdmin();
const ME = sampleAdmin({ id: ME_ID, displayName: 'Ada', email: 'ada@zappyo.games' });

beforeEach(() => {
  memoryRouter.reset('/system/admin-users');
  listAdminUsers.mockReset();
  runAdminUserAction.mockReset();
});

describe('AdminUsersTable', () => {
  it('shows a loading state, then the admins with status, roles and two-factor', async () => {
    let answer: (page: ListResult<AdminUser>) => void = () => undefined;
    listAdminUsers.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    renderInPanel(<AdminUsersTable />);
    expect(screen.getByText('Loading the admin users').getAttribute('role')).toBe('status');

    answer(pageOf([ME, sampleAdmin({ isTwoFactorEnrolled: true, status: 'INVITED' })]));
    const grace = await screen.findByRole('link', { name: 'Grace' });
    expect(grace.getAttribute('href')).toBe(`/system/admin-users/${GRACE.id}`);
    const row = grace.closest('tr');
    if (row === null) {
      throw new Error('No row.');
    }
    expect(within(row).getByText('Invited')).toBeDefined();
    expect(within(row).getByText('Game manager')).toBeDefined();
    expect(within(row).getByText('On')).toBeDefined();
  });

  it('shows the error state with the request id', async () => {
    listAdminUsers.mockRejectedValue(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Down.', requestId: 'req-9' }),
    );
    renderInPanel(<AdminUsersTable />);
    expect(await screen.findByText('We could not load the admin users')).toBeDefined();
    expect(screen.getByText(/req-9/)).toBeDefined();
  });

  it('shows the empty state with a way to invite', async () => {
    listAdminUsers.mockResolvedValue(pageOf([]));
    renderInPanel(<AdminUsersTable />);
    expect(await screen.findByText('No other admins yet')).toBeDefined();
    expect(screen.getByRole('link', { name: 'Invite an admin' }).getAttribute('href')).toBe(
      '/system/admin-users/new',
    );
  });

  it('searches and filters through the URL', async () => {
    listAdminUsers.mockResolvedValue(pageOf([GRACE]));
    memoryRouter.reset('/system/admin-users?status=disabled&q=gra');
    renderInPanel(<AdminUsersTable />);
    await screen.findByRole('link', { name: 'Grace' });
    expect(listAdminUsers).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'disabled', q: 'gra', page: 1 }),
      expect.anything(),
    );
  });

  it('never offers to disable your own account', async () => {
    listAdminUsers.mockResolvedValue(pageOf([ME]));
    const user = renderInPanel(<AdminUsersTable />);
    await screen.findByRole('link', { name: 'Ada' });
    await user.click(screen.getByRole('button', { name: 'Actions for Ada' }));
    expect(screen.getByRole('menuitem', { name: 'Open' })).toBeDefined();
    expect(screen.queryByRole('menuitem', { name: 'Disable' })).toBeNull();
  });

  it('disables another admin after asking, and shows a refusal in the dialog', async () => {
    listAdminUsers.mockResolvedValue(pageOf([GRACE]));
    runAdminUserAction.mockRejectedValueOnce(
      new ApiError({
        status: 422,
        code: 'LAST_SUPER_ADMIN',
        message:
          'At least one active Super Admin must remain. Make someone else Super Admin first.',
        requestId: 'req-1',
      }),
    );
    runAdminUserAction.mockResolvedValueOnce(sampleAdmin({ isActive: false, status: 'DISABLED' }));
    const user = renderInPanel(<AdminUsersTable />);
    await screen.findByRole('link', { name: 'Grace' });
    await user.click(screen.getByRole('button', { name: 'Actions for Grace' }));
    await user.click(screen.getByRole('menuitem', { name: 'Disable' }));

    const dialog = screen.getByRole('alertdialog', { name: 'Disable Grace?' });
    await user.click(within(dialog).getByRole('button', { name: 'Disable admin' }));
    expect(await within(dialog).findByRole('alert')).toHaveProperty(
      'textContent',
      'At least one active Super Admin must remain. Make someone else Super Admin first.',
    );

    await user.click(within(dialog).getByRole('button', { name: 'Disable admin' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(runAdminUserAction).toHaveBeenLastCalledWith(GRACE.id, 'disable');
    expect(await screen.findByText('Grace is disabled')).toBeDefined();
  });
});
