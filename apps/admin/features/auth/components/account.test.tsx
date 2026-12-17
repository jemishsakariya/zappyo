import { screen, waitFor, within } from '@testing-library/react';
import type {
  AdminSessionSummary,
  ChangePasswordBody,
  MyProfile,
  PaginationQuery,
  TwoFactorStatus,
  UpdateMyProfileBody,
} from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, type ApiErrorCode } from '@/services/api-error';
import type { ListResult } from '@/services/api-client';
import { renderInPanel } from '@/test/admin-users-samples';
import { sampleSession } from '@/test/sample-session';

import { AccountNameForm } from './account-name-form';
import {
  ChangePasswordForm,
  PASSWORD_CHANGED_MESSAGE,
  SAME_PASSWORD_MESSAGE,
  WRONG_CURRENT_PASSWORD_MESSAGE,
} from './change-password-form';
import { MySessionsList } from './my-sessions-list';
import { TwoFactorSettings } from './two-factor-settings';

const mocks = vi.hoisted(() => ({
  changeMyPassword: vi.fn<(body: ChangePasswordBody) => Promise<void>>(),
  updateMyProfile: vi.fn<(body: UpdateMyProfileBody) => Promise<MyProfile>>(),
  listMySessions: vi.fn<(params: PaginationQuery) => Promise<ListResult<AdminSessionSummary>>>(),
  endMySession: vi.fn<(sessionId: string) => Promise<void>>(),
  endMyOtherSessions: vi.fn<() => Promise<void>>(),
  getTwoFactorStatus: vi.fn<() => Promise<TwoFactorStatus>>(),
  refresh: vi.fn<() => void>(),
}));
vi.mock('../api/auth.api', () => mocks);
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));

const NEW_PASSWORD = 'a long new passphrase';

function apiError(status: number, code: ApiErrorCode): ApiError {
  return new ApiError({ status, code, message: 'x', requestId: 'req-1' });
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) {
    mock.mockReset();
  }
});

describe('ChangePasswordForm', () => {
  function form(): HTMLElement {
    return screen.getByRole('form', { name: 'Change password' });
  }

  async function fill(
    user: ReturnType<typeof renderInPanel>,
    values: { current: string; next: string; again: string },
  ): Promise<void> {
    await user.type(within(form()).getByLabelText('Current password'), values.current);
    await user.type(within(form()).getByLabelText('New password'), values.next);
    await user.type(within(form()).getByLabelText('Type the new password again'), values.again);
    await user.click(within(form()).getByRole('button', { name: 'Change password' }));
  }

  it('shows the password rules on their fields and sends nothing', async () => {
    const user = renderInPanel(<ChangePasswordForm />);

    await user.click(within(form()).getByRole('button', { name: 'Change password' }));
    expect(await within(form()).findByText('Enter your current password.')).toBeDefined();
    const newPassword = within(form()).getByLabelText('New password');
    expect(newPassword.getAttribute('aria-invalid')).toBe('true');

    await fill(user, { current: 'old password 1', next: 'short', again: 'short' });
    expect(
      document.getElementById(newPassword.getAttribute('aria-describedby') ?? '')?.textContent,
    ).toMatch(/12/);

    await user.clear(newPassword);
    await user.type(newPassword, 'old password 1');
    await user.click(within(form()).getByRole('button', { name: 'Change password' }));
    expect(await within(form()).findByText(SAME_PASSWORD_MESSAGE)).toBeDefined();

    await user.clear(newPassword);
    await user.type(newPassword, NEW_PASSWORD);
    await user.click(within(form()).getByRole('button', { name: 'Change password' }));
    expect(await within(form()).findByText('The two passwords are not the same.')).toBeDefined();
    expect(mocks.changeMyPassword).not.toHaveBeenCalled();
  });

  it('puts a wrong current password on its field', async () => {
    mocks.changeMyPassword.mockRejectedValue(apiError(401, 'INVALID_CREDENTIALS'));
    const user = renderInPanel(<ChangePasswordForm />);

    await fill(user, { current: 'not my password', next: NEW_PASSWORD, again: NEW_PASSWORD });

    const current = within(form()).getByLabelText('Current password');
    expect(await within(form()).findByText(WRONG_CURRENT_PASSWORD_MESSAGE)).toBeDefined();
    expect(current.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(current);
  });

  it('says when to try again after too many attempts', async () => {
    mocks.changeMyPassword.mockRejectedValue(
      new ApiError({
        status: 429,
        code: 'RATE_LIMITED',
        message: 'x',
        requestId: 'r',
        retryAfterSeconds: 120,
      }),
    );
    const user = renderInPanel(<ChangePasswordForm />);
    await fill(user, { current: 'old password 1', next: NEW_PASSWORD, again: NEW_PASSWORD });
    expect((await within(form()).findByRole('alert')).textContent).toBe(
      'Too many attempts. Try again in 2 minutes.',
    );
  });

  it('sends the current and new password, then empties the form and says the others are signed out', async () => {
    mocks.changeMyPassword.mockResolvedValue(undefined);
    const user = renderInPanel(<ChangePasswordForm />);

    await fill(user, { current: 'old password 1', next: NEW_PASSWORD, again: NEW_PASSWORD });

    expect(await screen.findByText(PASSWORD_CHANGED_MESSAGE)).toBeDefined();
    expect(mocks.changeMyPassword.mock.calls[0]?.[0]).toEqual({
      currentPassword: 'old password 1',
      newPassword: NEW_PASSWORD,
    });
    for (const label of ['Current password', 'New password', 'Type the new password again']) {
      expect(within(form()).getByLabelText<HTMLInputElement>(label).value).toBe('');
    }
  });
});

describe('AccountNameForm', () => {
  it('starts with my name, saves a new one trimmed and reloads the session', async () => {
    mocks.updateMyProfile.mockResolvedValue({ displayName: 'Ana Lima' });
    const user = renderInPanel(<AccountNameForm />);
    const name = screen.getByLabelText<HTMLInputElement>('Name (required)');
    expect(name.value).toBe(sampleSession().admin.displayName);

    await user.clear(name);
    await user.type(name, '  Ana Lima ');
    await user.click(screen.getByRole('button', { name: 'Save name' }));

    expect(await screen.findByText('Name saved')).toBeDefined();
    expect(mocks.updateMyProfile.mock.calls[0]?.[0]).toEqual({ displayName: 'Ana Lima' });
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
    expect(name.value).toBe('Ana Lima');
  });

  it('refuses an empty name', async () => {
    const user = renderInPanel(<AccountNameForm />);
    await user.clear(screen.getByLabelText('Name (required)'));
    await user.click(screen.getByRole('button', { name: 'Save name' }));
    expect(await screen.findByText('Enter a name.')).toBeDefined();
    expect(mocks.updateMyProfile).not.toHaveBeenCalled();
  });
});

describe('My account', () => {
  it('has one primary action, the name form Save; the password and two-factor buttons are secondary (P8-AD-08)', async () => {
    mocks.getTwoFactorStatus.mockResolvedValue({
      isEnabled: false,
      enabledAt: null,
      recoveryCodesLeft: 0,
    });
    renderInPanel(
      <>
        <AccountNameForm />
        <ChangePasswordForm />
        <TwoFactorSettings />
      </>,
    );
    expect(await screen.findByRole('link', { name: 'Turn on two-factor' })).toBeDefined();
    const primary = [...document.querySelectorAll('button, a')].filter((element) =>
      element.className.includes('bg-acc-fill'),
    );
    expect(primary.map((element) => element.textContent)).toEqual(['Save name']);
  });
});

describe('MySessionsList', () => {
  const CHROME =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  const FIREFOX = 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0';
  const IPHONE =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';

  function sessionOf(overrides: Partial<AdminSessionSummary>): AdminSessionSummary {
    return {
      id: '01900000-0000-7000-8000-00000000c001',
      state: 'ACTIVE',
      userAgent: CHROME,
      createdAt: '2026-12-05T08:00:00.000Z',
      lastSeenAt: '2026-12-05T09:00:00.000Z',
      expiresAt: '2026-12-05T20:00:00.000Z',
      isCurrent: false,
      ...overrides,
    };
  }

  const CURRENT = sessionOf({ id: '01900000-0000-7000-8000-00000000c001', isCurrent: true });
  const PHONE = sessionOf({
    id: '01900000-0000-7000-8000-00000000c002',
    userAgent: IPHONE,
    lastSeenAt: '2026-12-05T09:30:00.000Z',
  });
  const LAPTOP = sessionOf({ id: '01900000-0000-7000-8000-00000000c003', userAgent: FIREFOX });

  function pageOf(items: AdminSessionSummary[]): ListResult<AdminSessionSummary> {
    return { data: items, meta: { page: 1, pageSize: 100, total: items.length, totalPages: 1 } };
  }

  function rows(): string[] {
    return within(screen.getByRole('list'))
      .getAllByRole('listitem')
      .map((row) => row.textContent);
  }

  it('lists this device first, then the most recently used, with each browser named', async () => {
    mocks.listMySessions.mockResolvedValue(pageOf([LAPTOP, CURRENT, PHONE]));
    renderInPanel(<MySessionsList />);

    await screen.findByText('Chrome on Windows');
    const [first, second, third] = rows();
    expect(first).toContain('Chrome on Windows');
    expect(first).toContain('This device');
    expect(second).toContain('Safari on iPhone');
    expect(third).toContain('Firefox on Linux');
    expect(mocks.listMySessions.mock.calls[0]?.[0]).toEqual({ page: 1, pageSize: 100 });
  });

  it('signs out one other session and loads the list again', async () => {
    mocks.listMySessions
      .mockResolvedValueOnce(pageOf([CURRENT, PHONE]))
      .mockResolvedValue(pageOf([CURRENT]));
    mocks.endMySession.mockResolvedValue(undefined);
    const user = renderInPanel(<MySessionsList />);

    await user.click(await screen.findByRole('button', { name: /^Sign out Safari on iPhone/ }));

    expect(mocks.endMySession).toHaveBeenCalledWith(PHONE.id);
    expect(await screen.findByText('Signed out Safari on iPhone.')).toBeDefined();
    expect(await screen.findByText('You are not signed in anywhere else.')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Sign out other sessions' })).toBeNull();
  });

  it('signs out every other session after a confirm', async () => {
    mocks.listMySessions
      .mockResolvedValueOnce(pageOf([CURRENT, PHONE, LAPTOP]))
      .mockResolvedValue(pageOf([CURRENT]));
    mocks.endMyOtherSessions.mockResolvedValue(undefined);
    const user = renderInPanel(<MySessionsList />);

    await user.click(await screen.findByRole('button', { name: 'Sign out other sessions' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Sign out your other sessions?' });
    await user.click(within(dialog).getByRole('button', { name: 'Sign out others' }));

    expect(mocks.endMyOtherSessions).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Your other sessions are signed out.')).toBeDefined();
    await waitFor(() => {
      expect(rows()).toHaveLength(1);
    });
  });

  it('shows why a sign-out failed', async () => {
    mocks.listMySessions.mockResolvedValue(pageOf([CURRENT, PHONE]));
    mocks.endMySession.mockRejectedValue(apiError(404, 'NOT_FOUND'));
    const user = renderInPanel(<MySessionsList />);

    await user.click(await screen.findByRole('button', { name: /^Sign out Safari on iPhone/ }));
    expect(await screen.findByText('x')).toBeDefined();
  });

  it('offers to load again when the list cannot be read', async () => {
    mocks.listMySessions.mockRejectedValueOnce(apiError(500, 'INTERNAL_ERROR'));
    const user = renderInPanel(<MySessionsList />);
    const retry = await screen.findByRole('button', { name: 'Try again' });
    mocks.listMySessions.mockResolvedValue(pageOf([CURRENT]));
    await user.click(retry);
    expect(await screen.findByText('This device')).toBeDefined();
  });
});
