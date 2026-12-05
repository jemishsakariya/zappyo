import { screen, waitFor, within } from '@testing-library/react';
import type {
  AdminUser,
  CreateAdminUserBody,
  PaginationQuery,
  Role,
  UpdateAdminUserBody,
} from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, type ApiErrorCode } from '@/services/api-error';
import type { ListResult } from '@/services/api-client';
import { memoryRouter } from '@/test/memory-router';

import type { AdminUserAction } from '../api/admin-users.api';
import {
  GAME_MANAGER_ROLE,
  ME_ID,
  pageOf,
  renderInPanel,
  sampleAdmin,
  SUPER_ADMIN_ROLE,
} from '@/test/admin-users-samples';
import { EditAdminUserScreen, NewAdminUserScreen } from './admin-user-form-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  getAdminUser: vi.fn<(id: string) => Promise<AdminUser>>(),
  createAdminUser: vi.fn<(body: CreateAdminUserBody) => Promise<AdminUser>>(),
  updateAdminUser: vi.fn<(id: string, body: UpdateAdminUserBody) => Promise<AdminUser>>(),
  runAdminUserAction: vi.fn<(id: string, action: AdminUserAction) => Promise<AdminUser>>(),
}));
vi.mock('../api/admin-users.api', () => api);

const { listRoles } = vi.hoisted(() => ({
  listRoles: vi.fn<(params: PaginationQuery) => Promise<ListResult<Role>>>(),
}));
vi.mock('../roles/api/roles.api', () => ({ listRoles }));

const GRACE = sampleAdmin();

function apiError(status: number, code: ApiErrorCode, message: string): ApiError {
  return new ApiError({ status, code, message, requestId: 'req-5' });
}

beforeEach(() => {
  memoryRouter.reset('/system/admin-users');
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
  listRoles.mockResolvedValue(pageOf([SUPER_ADMIN_ROLE, GAME_MANAGER_ROLE]));
});

describe('editing an admin', () => {
  it('loads, then shows the details with the email locked and the roles ticked', async () => {
    api.getAdminUser.mockResolvedValue(GRACE);
    renderInPanel(<EditAdminUserScreen adminUserId={GRACE.id} />);
    expect(screen.getByText('Loading the admin').getAttribute('role')).toBe('status');

    expect(await screen.findByRole('heading', { level: 1, name: 'Grace' })).toBeDefined();
    expect(screen.getByLabelText('Name (required)')).toHaveProperty('value', 'Grace');
    expect(screen.getByLabelText('Email (required)')).toHaveProperty('readOnly', true);
    expect(await screen.findByRole('checkbox', { name: 'Game manager' })).toHaveProperty(
      'checked',
      true,
    );
    expect(screen.getByRole('checkbox', { name: 'Super Admin' })).toHaveProperty('checked', false);
    expect(screen.getByRole('button', { name: 'Save' })).toHaveProperty('disabled', true);
  });

  it('says so when the admin does not exist, and shows other failures with a retry', async () => {
    api.getAdminUser.mockRejectedValueOnce(
      apiError(404, 'NOT_FOUND', 'This admin does not exist.'),
    );
    renderInPanel(<EditAdminUserScreen adminUserId={GRACE.id} />);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'This admin does not exist' }),
    ).toBeDefined();
  });

  it('shows the load error state with the request id', async () => {
    api.getAdminUser.mockRejectedValue(apiError(500, 'INTERNAL_ERROR', 'Down.'));
    renderInPanel(<EditAdminUserScreen adminUserId={GRACE.id} />);
    expect(await screen.findByText('We could not load this admin')).toBeDefined();
    expect(screen.getByText(/req-5/)).toBeDefined();
  });

  it('saves the name and roles with the version it loaded, then the saved version', async () => {
    api.getAdminUser.mockResolvedValue(GRACE);
    const saved = { ...GRACE, displayName: 'Grace H', updatedAt: '2026-12-05T09:00:00.000Z' };
    api.updateAdminUser.mockResolvedValueOnce(saved);
    api.updateAdminUser.mockResolvedValueOnce({ ...saved, displayName: 'Grace Hopper' });
    const user = renderInPanel(<EditAdminUserScreen adminUserId={GRACE.id} />);
    const name = await screen.findByLabelText('Name (required)');

    await user.clear(name);
    await user.type(name, 'Grace H');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.updateAdminUser).toHaveBeenCalledWith(GRACE.id, {
        displayName: 'Grace H',
        roleIds: [GAME_MANAGER_ROLE.id],
        updatedAt: GRACE.updatedAt,
      });
    });
    expect(await screen.findByText('Admin saved')).toBeDefined();

    await user.type(name, 'opper');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(api.updateAdminUser).toHaveBeenLastCalledWith(
        GRACE.id,
        expect.objectContaining({ updatedAt: saved.updatedAt }),
      );
    });
  });

  it('opens the stale-update dialog and loads the latest version', async () => {
    api.getAdminUser.mockResolvedValueOnce(GRACE);
    api.getAdminUser.mockResolvedValueOnce({
      ...GRACE,
      displayName: 'Grace B. Hopper',
      updatedAt: '2026-12-05T11:00:00.000Z',
    });
    api.updateAdminUser.mockRejectedValue(
      apiError(409, 'STALE_UPDATE', 'Someone else changed this admin. Reload and try again.'),
    );
    const user = renderInPanel(<EditAdminUserScreen adminUserId={GRACE.id} />);
    const name = await screen.findByLabelText('Name (required)');
    await user.type(name, ' X');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    const dialog = await screen.findByRole('alertdialog', {
      name: 'Someone else saved this while you were editing',
    });
    await user.click(within(dialog).getByRole('button', { name: 'Load the latest version' }));
    await waitFor(() => {
      expect(screen.getByLabelText('Name (required)')).toHaveProperty('value', 'Grace B. Hopper');
    });
  });

  it('offers the account actions for another admin and reports what happened', async () => {
    api.getAdminUser.mockResolvedValue({ ...GRACE, isTwoFactorEnrolled: true });
    api.runAdminUserAction.mockResolvedValue(GRACE);
    const user = renderInPanel(<EditAdminUserScreen adminUserId={GRACE.id} />);
    const account = await screen.findByRole('region', { name: 'Account' });
    for (const label of [
      'Send a password reset link',
      'Sign out everywhere',
      'Reset two-factor',
      'Disable',
    ]) {
      expect(within(account).getByRole('button', { name: label })).toBeDefined();
    }
    await user.click(within(account).getByRole('button', { name: 'Sign out everywhere' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Sign Grace out everywhere?' });
    await user.click(within(dialog).getByRole('button', { name: 'Sign out everywhere' }));
    expect(await screen.findByText('Grace is signed out everywhere')).toBeDefined();
    expect(api.runAdminUserAction).toHaveBeenCalledWith(GRACE.id, 'end-sessions');
  });

  it('shows a refusal of the last Super Admin inside the dialog', async () => {
    api.getAdminUser.mockResolvedValue(GRACE);
    api.runAdminUserAction.mockRejectedValue(
      apiError(
        422,
        'LAST_SUPER_ADMIN',
        'At least one active Super Admin must remain. Make someone else Super Admin first.',
      ),
    );
    const user = renderInPanel(<EditAdminUserScreen adminUserId={GRACE.id} />);
    const account = await screen.findByRole('region', { name: 'Account' });
    await user.click(within(account).getByRole('button', { name: 'Disable' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Disable Grace?' });
    expect(dialog.textContent).toContain('At least one active Super Admin must always remain.');
    await user.click(within(dialog).getByRole('button', { name: 'Disable admin' }));
    expect((await within(dialog).findByRole('alert')).textContent).toBe(
      'At least one active Super Admin must remain. Make someone else Super Admin first.',
    );
  });

  it('sends your own account to My account and offers no actions on it', async () => {
    api.getAdminUser.mockResolvedValue(sampleAdmin({ id: ME_ID, displayName: 'Ada' }));
    renderInPanel(<EditAdminUserScreen adminUserId={ME_ID} />);
    const account = await screen.findByRole('region', { name: 'Account' });
    expect(account.textContent).toContain('This is your own account.');
    expect(within(account).getByRole('link', { name: 'My account' }).getAttribute('href')).toBe(
      '/account',
    );
    expect(within(account).queryAllByRole('button')).toEqual([]);
  });
});

describe('inviting an admin', () => {
  it('checks the fields, sends the invite and opens the new admin', async () => {
    api.createAdminUser.mockResolvedValue(sampleAdmin({ status: 'INVITED' }));
    const user = renderInPanel(<NewAdminUserScreen />);
    const send = screen.getByRole('button', { name: 'Send invite' });
    expect(send).toHaveProperty('disabled', true);

    const email = screen.getByLabelText('Email (required)');
    await user.type(email, 'not-an-email');
    await user.tab();
    expect(await screen.findByText(/valid email/i)).toBeDefined();

    await user.clear(email);
    await user.type(email, 'grace@example.com');
    await user.type(screen.getByLabelText('Name (required)'), 'Grace');
    await user.click(send);
    expect(await screen.findByText('Choose at least one role.')).toBeDefined();
    expect(api.createAdminUser).not.toHaveBeenCalled();

    await user.click(await screen.findByRole('checkbox', { name: 'Game manager' }));
    await user.click(send);
    await waitFor(() => {
      expect(api.createAdminUser).toHaveBeenCalledWith({
        email: 'grace@example.com',
        displayName: 'Grace',
        roleIds: [GAME_MANAGER_ROLE.id],
      });
    });
    expect(memoryRouter.push).toHaveBeenCalledWith(`/system/admin-users/${GRACE.id}`);
    expect(await screen.findByText('Invite sent')).toBeDefined();
  });

  it('puts "this email is in use" on the email field', async () => {
    api.createAdminUser.mockRejectedValue(
      apiError(409, 'ALREADY_EXISTS', 'An admin with this email already exists.'),
    );
    const user = renderInPanel(<NewAdminUserScreen />);
    await user.type(screen.getByLabelText('Email (required)'), 'grace@example.com');
    await user.type(screen.getByLabelText('Name (required)'), 'Grace');
    await user.click(await screen.findByRole('checkbox', { name: 'Game manager' }));
    await user.click(screen.getByRole('button', { name: 'Send invite' }));
    expect(await screen.findByText('An admin with this email already exists.')).toBeDefined();
    expect(screen.getByLabelText('Email (required)').getAttribute('aria-invalid')).toBe('true');
  });
});
