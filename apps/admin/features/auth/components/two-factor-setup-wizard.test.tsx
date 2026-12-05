import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@zappyo/ui';

import { ApiError } from '@/services/api-error';

import TwoFactorSetupPage from '@/app/(enrolment)/two-factor/setup/page';

import { TwoFactorSetupWizard } from './two-factor-setup-wizard';

const { replace, startTotpEnrolment, confirmTotpEnrolment, refreshCsrfToken } = vi.hoisted(() => ({
  replace: vi.fn(),
  startTotpEnrolment: vi.fn(),
  confirmTotpEnrolment: vi.fn(),
  refreshCsrfToken: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));
vi.mock('@/services/api-client', () => ({ apiClient: { refreshCsrfToken } }));
vi.mock('../api/auth.api', () => ({ startTotpEnrolment, confirmTotpEnrolment }));

const ENROLMENT = {
  secret: 'JBSWY3DPEHPK3PXP',
  otpauthUrl: 'otpauth://totp/Zappyo%20Admin:ada%40zappyo.games?secret=JBSWY3DPEHPK3PXP',
};
const CODES = ['aaaaa-bbbbb', 'ccccc-ddddd', 'eeeee-fffff'];

function apiError(status: number, code: ApiError['code']): ApiError {
  return new ApiError({ status, code, message: 'internal words', requestId: 'r' });
}

function renderWizard(next: string | null = null): ReturnType<typeof userEvent.setup> {
  render(
    <ToastProvider>
      <TwoFactorSetupWizard next={next} />
    </ToastProvider>,
  );
  return userEvent.setup();
}

/** Steps 1 and 2 with a right code: the wizard then shows the recovery codes. */
async function reachRecoveryCodes(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.click(await screen.findByRole('button', { name: 'Next' }));
  await user.type(screen.getByLabelText('Six-digit code'), '123456');
  await screen.findByRole('heading', { name: 'Save your recovery codes' });
}

beforeEach(() => {
  replace.mockReset();
  startTotpEnrolment.mockReset().mockResolvedValue(ENROLMENT);
  confirmTotpEnrolment.mockReset().mockResolvedValue({ recoveryCodes: CODES });
  refreshCsrfToken.mockReset().mockResolvedValue(undefined);
});

describe('TwoFactorSetupWizard', () => {
  it('starts one enrolment and shows the QR code and the key in groups of four', async () => {
    renderWizard();
    expect(screen.getByText('Step 1 of 3')).toBeDefined();
    const qr = await screen.findByRole('img', {
      name: 'QR code to scan with your authenticator app',
    });
    expect(qr.getAttribute('src')).toMatch(/^data:image\/svg\+xml/);
    expect(screen.getByText('JBSW Y3DP EHPK 3PXP')).toBeDefined();
    expect(startTotpEnrolment).toHaveBeenCalledTimes(1);
  });

  it('confirms the first code as soon as six digits are typed and shows the recovery codes', async () => {
    const user = renderWizard();
    await reachRecoveryCodes(user);
    expect(confirmTotpEnrolment).toHaveBeenCalledWith({ code: '123456' });
    expect(refreshCsrfToken).toHaveBeenCalled();
    expect(screen.getByText('Step 3 of 3')).toBeDefined();
    const list = screen.getByRole('list', { name: 'Recovery codes' });
    expect(list.textContent).toBe(CODES.join(''));
    expect(document.activeElement).toBe(
      screen.getByRole('heading', { name: 'Save your recovery codes' }),
    );
  });

  it('keeps the admin on step 2 after a wrong confirmation code', async () => {
    confirmTotpEnrolment.mockRejectedValue(apiError(401, 'INVALID_CREDENTIALS'));
    const user = renderWizard();
    await user.click(await screen.findByRole('button', { name: 'Next' }));
    const field = screen.getByLabelText<HTMLInputElement>('Six-digit code');
    await user.type(field, '000000');
    expect((await screen.findByRole('alert')).textContent).toBe(
      'That code is not correct. Check the time on your phone and try again.',
    );
    expect(screen.getByText('Step 2 of 3')).toBeDefined();
    expect(field.value).toBe('');
    expect(screen.queryByRole('list', { name: 'Recovery codes' })).toBeNull();
  });

  it('keeps Continue disabled until "I have saved these codes" is ticked', async () => {
    const user = renderWizard('/games');
    await reachRecoveryCodes(user);
    const continueButton = screen.getByRole('button', { name: 'Continue' });
    expect(continueButton).toHaveProperty('disabled', true);
    await user.click(continueButton);
    expect(replace).not.toHaveBeenCalled();

    await user.click(screen.getByRole('checkbox', { name: 'I have saved these codes' }));
    expect(continueButton).toHaveProperty('disabled', false);
    await user.click(continueButton);
    expect(replace).toHaveBeenCalledWith('/games');
  });

  it('copies the recovery codes and confirms it with a toast', async () => {
    const user = renderWizard();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    await reachRecoveryCodes(user);
    await user.click(screen.getByRole('button', { name: 'Copy' }));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('ccccc-ddddd\n'));
    expect(await screen.findByText('Recovery codes copied.')).toBeDefined();
  });

  it('downloads the recovery codes as a text file', async () => {
    const createObjectURL = vi.fn(() => 'blob:codes');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }));
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    const user = renderWizard();
    await reachRecoveryCodes(user);
    await user.click(screen.getByRole('button', { name: 'Download' }));
    expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
    const link: unknown = click.mock.contexts[0];
    if (!(link instanceof HTMLAnchorElement)) {
      throw new Error('No link was clicked.');
    }
    expect(link.download).toBe('zappyo-admin-recovery-codes.txt');
    expect(link.href).toBe('blob:codes');
    click.mockRestore();
    vi.unstubAllGlobals();
  });

  it('goes back from step 2 to the QR code', async () => {
    const user = renderWizard();
    await user.click(await screen.findByRole('button', { name: 'Next' }));
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByText('Step 1 of 3')).toBeDefined();
    expect(startTotpEnrolment).toHaveBeenCalledTimes(1);
  });

  it('offers to try again when the enrolment cannot start', async () => {
    startTotpEnrolment.mockRejectedValueOnce(apiError(500, 'INTERNAL_ERROR'));
    const user = renderWizard();
    expect((await screen.findByRole('alert')).textContent).toBe(
      'We could not start two-factor setup. Please try again.',
    );
    expect(screen.getByRole('button', { name: 'Next' })).toHaveProperty('disabled', true);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('JBSW Y3DP EHPK 3PXP')).toBeDefined();
  });

  it('sends the admin back to sign in when there is no session', async () => {
    startTotpEnrolment.mockRejectedValue(apiError(401, 'UNAUTHENTICATED'));
    renderWizard('/games');
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Your sign-in has expired. Please sign in again.',
    );
    expect(screen.getByRole('link', { name: 'Back to sign in' }).getAttribute('href')).toBe(
      '/login?next=%2Fgames',
    );
  });
});

describe('the /two-factor/setup page', () => {
  it('ignores a next parameter that points to another site', async () => {
    render(
      <ToastProvider>
        {await TwoFactorSetupPage({
          searchParams: Promise.resolve({ next: 'https://evil.example' }),
        })}
      </ToastProvider>,
    );
    const user = userEvent.setup();
    expect(screen.getByRole('heading', { level: 1, name: 'Set up two-factor' })).toBeDefined();
    await reachRecoveryCodes(user);
    await user.click(screen.getByRole('checkbox', { name: 'I have saved these codes' }));
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(replace).toHaveBeenCalledWith('/');
  });
});
