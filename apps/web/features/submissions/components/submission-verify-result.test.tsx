import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { BotCheckControl } from '@/features/bot-check';
import { ApiError, ApiNetworkError } from '@/services/api-errors';
import {
  resendSubmissionVerification,
  verifySubmissionEmail,
} from '@/services/submissions.service';

import { SubmissionVerifyResult } from './submission-verify-result';

vi.mock('@/services/submissions.service', () => ({
  verifySubmissionEmail: vi.fn(),
  resendSubmissionVerification: vi.fn(),
}));
const botCheck = vi.hoisted(() => ({ reset: vi.fn() }));
vi.mock('@/features/bot-check', () => ({
  useBotCheck: (): BotCheckControl => ({
    token: 'XXXX.DUMMY.TOKEN.XXXX',
    status: 'passed',
    reset: botCheck.reset,
    retry: () => undefined,
    placeWidget: () => undefined,
  }),
  BotCheck: () => null,
}));

const TOKEN = 'v'.repeat(43);
const SUBMISSION_ID = '0195f2a0-0000-7000-8000-000000000001';

function openWith(search: string): void {
  window.history.replaceState(null, '', `/submit-game/verify${search}`);
}

function invalidToken(): ApiError {
  return new ApiError({
    status: 400,
    code: 'INVALID_TOKEN',
    message: 'API text',
    requestId: null,
    details: null,
    retryAfterSeconds: null,
  });
}

function renderResult() {
  return render(<SubmissionVerifyResult botCheckSiteKey="1x00000000000000000000AA" />);
}

beforeEach(() => {
  openWith(`?token=${TOKEN}`);
});

afterEach(() => {
  vi.resetAllMocks();
});

describe('SubmissionVerifyResult', () => {
  it('confirms the email, takes the token out of the address, and says the game is in the queue', async () => {
    vi.mocked(verifySubmissionEmail).mockResolvedValue({
      submissionId: SUBMISSION_ID,
      status: 'SCANNING',
      gameTitle: 'Rocket Run',
    });
    renderResult();
    expect(screen.getByRole('status').textContent).toBe('Confirming your email…');
    expect(
      await screen.findByRole('heading', { name: 'Your game is in the review queue' }),
    ).toBeTruthy();
    expect(screen.getByText(/the files of “Rocket Run”/)).toBeTruthy();
    expect(verifySubmissionEmail).toHaveBeenCalledTimes(1);
    expect(verifySubmissionEmail).toHaveBeenCalledWith(TOKEN);
    expect(window.location.search).toBe('');
    expect(document.body.innerHTML).not.toContain(TOKEN);
  });

  it('asks for the files when the email is confirmed first', async () => {
    vi.mocked(verifySubmissionEmail).mockResolvedValue({
      submissionId: SUBMISSION_ID,
      status: 'AWAITING_FILES',
      gameTitle: 'Rocket Run',
    });
    renderResult();
    expect(await screen.findByRole('heading', { name: 'Your email is confirmed' })).toBeTruthy();
    expect(screen.getByText(/Now add the files of “Rocket Run”/)).toBeTruthy();
  });

  it('offers a new link for a used or expired one, sent with the old token', async () => {
    const user = userEvent.setup();
    vi.mocked(verifySubmissionEmail).mockRejectedValue(invalidToken());
    vi.mocked(resendSubmissionVerification).mockResolvedValue();
    renderResult();
    expect(
      await screen.findByRole('heading', { name: 'This link has expired or was already used' }),
    ).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Send the email again' }));

    expect(resendSubmissionVerification).toHaveBeenCalledWith({
      token: TOKEN,
      botCheckToken: 'XXXX.DUMMY.TOKEN.XXXX',
    });
    expect((await screen.findByRole('status')).textContent).toContain('a new link is on its way');
    expect(botCheck.reset).toHaveBeenCalledTimes(1);
  });

  it('sends nothing for an address without a token, or with one that is not a token', async () => {
    openWith('');
    const { unmount } = renderResult();
    expect(await screen.findByRole('heading', { name: 'This link is not valid' })).toBeTruthy();
    unmount();
    openWith('?token=not%20a%20token');
    renderResult();
    expect(await screen.findByRole('heading', { name: 'This link is not valid' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Go to the game submission page' })).toBeTruthy();
    expect(verifySubmissionEmail).not.toHaveBeenCalled();
    expect(window.location.search).toBe('');
  });

  it('tries again with the same token after a lost connection', async () => {
    const user = userEvent.setup();
    vi.mocked(verifySubmissionEmail)
      .mockRejectedValueOnce(new ApiNetworkError('/v1/submissions/verify-email', { cause: 1 }))
      .mockResolvedValueOnce({
        submissionId: SUBMISSION_ID,
        status: 'SCANNING',
        gameTitle: 'Rocket Run',
      });
    renderResult();
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('heading', { name: 'Your game is in the review queue' }),
    ).toBeTruthy();
    expect(vi.mocked(verifySubmissionEmail).mock.calls).toEqual([[TOKEN], [TOKEN]]);
  });
});
