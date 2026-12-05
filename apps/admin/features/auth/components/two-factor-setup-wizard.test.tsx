import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Toaster } from '@/components/feedback/toaster';
import { ApiError } from '@/services/api-error';
import { createQueryClient } from '@/services/query-client';

import { TwoFactorSetupWizard } from './two-factor-setup-wizard';

const { replace, startTotpEnrolment, confirmTotpEnrolment } = vi.hoisted(() => ({
  replace: vi.fn(),
  startTotpEnrolment: vi.fn(),
  confirmTotpEnrolment: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));
vi.mock('../api/auth.api', () => ({ startTotpEnrolment, confirmTotpEnrolment }));

const ENROLMENT = {
  secret: 'JBSWY3DPEHPK3PXP',
  otpauthUrl: 'otpauth://totp/Zappyo%20Admin:ada%40zappyo.games?secret=JBSWY3DPEHPK3PXP',
};
const CODES = ['aaaaa-bbbbb', 'ccccc-ddddd', 'eeeee-fffff'];

function apiError(status: number, code: ApiError['code']): ApiError {
  return new ApiError({ status, code, message: 'internal words', requestId: 'r' });
}

function renderWizard(): ReturnType<typeof userEvent.setup> {
  render(
    <QueryClientProvider client={createQueryClient()}>
      <TwoFactorSetupWizard />
    </QueryClientProvider>,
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
    expect(screen.getByText('Step 3 of 3')).toBeDefined();
    expect(
      screen.getByText(/Two-factor is on\. Your other sessions were signed out\./),
    ).toBeDefined();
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

  it('keeps Done disabled until "I have saved these codes" is ticked, then goes back to My account', async () => {
    render(<Toaster />);
    const user = renderWizard();
    await reachRecoveryCodes(user);
    const doneButton = screen.getByRole('button', { name: 'Done' });
    expect(doneButton).toHaveProperty('disabled', true);
    await user.click(doneButton);
    expect(replace).not.toHaveBeenCalled();

    await user.click(screen.getByRole('checkbox', { name: 'I have saved these codes' }));
    expect(doneButton).toHaveProperty('disabled', false);
    await user.click(doneButton);
    expect(replace).toHaveBeenCalledWith('/account');
    expect(await screen.findByText('Two-factor is on.')).toBeDefined();
  });

  it('offers Cancel back to My account on the first step', async () => {
    renderWizard();
    await screen.findByText('JBSW Y3DP EHPK 3PXP');
    expect(screen.getByRole('link', { name: 'Cancel' }).getAttribute('href')).toBe('/account');
  });

  it('copies the recovery codes and confirms it with a toast', async () => {
    render(<Toaster />);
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
});
