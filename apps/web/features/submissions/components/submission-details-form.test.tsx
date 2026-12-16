import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { BotCheckControl } from '@/features/bot-check';
import { BOT_CHECK_PENDING_MESSAGE } from '@/lib/form-messages';
import {
  ApiConflictError,
  ApiRateLimitedError,
  ApiValidationError,
  type ApiError,
} from '@/services/api-errors';
import { createSubmission } from '@/services/submissions.service';

import { TERMS_CHANGED_MESSAGE } from '../lib/submission-messages';
import { SubmissionDetailsForm } from './submission-details-form';

vi.mock('@/services/submissions.service', () => ({ createSubmission: vi.fn() }));
vi.mock('@/features/bot-check', () => ({ BotCheck: () => null }));

const TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';
const UPLOAD_TOKEN = 'u'.repeat(43);
const CREATED = {
  submissionId: '0195f2a0-0000-7000-8000-000000000001',
  status: 'PENDING_EMAIL_VERIFICATION' as const,
  uploadToken: UPLOAD_TOKEN,
  uploadTokenExpiresAt: '2026-12-17T10:00:00.000Z',
};

function botCheck(token: string | null = TOKEN): BotCheckControl {
  return {
    token,
    status: token === null ? 'loading' : 'passed',
    reset: vi.fn(),
    retry: () => undefined,
    placeWidget: () => undefined,
  };
}

function errorFields(
  status: number,
  code: NonNullable<ApiError['code']>,
  extra: { details?: unknown; retryAfterSeconds?: number } = {},
) {
  return {
    status,
    code,
    message: 'API text',
    requestId: null,
    details: extra.details ?? null,
    retryAfterSeconds: extra.retryAfterSeconds ?? null,
  };
}

function renderForm(check: BotCheckControl = botCheck(), onCreated = vi.fn()) {
  render(
    <SubmissionDetailsForm
      allowedGameTypes={['HTML5', 'PHASER', 'EXTERNAL_IFRAME']}
      termsVersion="developer-terms@r1"
      termsHref="/developer-terms"
      check={check}
      onCreated={onCreated}
    />,
  );
  return { check, onCreated };
}

type User = ReturnType<typeof userEvent.setup>;

async function fillIn(user: User): Promise<void> {
  await user.type(screen.getByLabelText('Developer or studio name'), 'Tiny Studio');
  await user.type(screen.getByLabelText('Contact name'), 'Ada');
  await user.type(screen.getByLabelText('Email'), 'ada@example.test');
  await user.type(screen.getByLabelText('Game title'), 'Rocket Run');
  await user.type(screen.getByLabelText('Description'), 'A rocket game with twenty levels.');
  await user.selectOptions(screen.getByLabelText('Game type'), 'PHASER');
  await user.type(screen.getByLabelText('Suggested categories (optional)'), 'Arcade, Space');
  await user.click(screen.getByLabelText('Desktop'));
  await user.click(
    screen.getByLabelText('I made this game, or I have the right to distribute it.'),
  );
  await user.click(screen.getByLabelText(/I have read and agree to the/));
}

function send(user: User): Promise<void> {
  return user.click(screen.getByRole('button', { name: 'Send and add files' }));
}

afterEach(() => {
  vi.resetAllMocks();
});

describe('SubmissionDetailsForm', () => {
  it('offers only the game types the settings allow, after the prompt', () => {
    renderForm();
    const options = Array.from(screen.getByLabelText('Game type').querySelectorAll('option'));
    expect(options.map((option) => option.value)).toEqual([
      '',
      'HTML5',
      'PHASER',
      'EXTERNAL_IFRAME',
    ]);
  });

  it('explains each required field and moves focus to the first problem', async () => {
    const user = userEvent.setup();
    renderForm();
    await send(user);

    expect(await screen.findByText('Enter your name or your studio’s name.')).toBeTruthy();
    for (const message of [
      'Enter a contact name.',
      'Enter the game’s title.',
      'Describe the game in at least 20 characters.',
      'Choose the game’s type.',
      'Choose at least one device.',
      'Confirm that you have the right to distribute this game.',
      'Agree to the developer terms.',
    ]) {
      expect(screen.getByText(message)).toBeTruthy();
    }
    expect(document.activeElement).toBe(screen.getByLabelText('Developer or studio name'));
    expect(screen.getByLabelText('Email').getAttribute('aria-invalid')).toBe('true');
    expect(createSubmission).not.toHaveBeenCalled();
  });

  it('checks the email and the addresses', async () => {
    const user = userEvent.setup();
    renderForm();
    await fillIn(user);
    await user.clear(screen.getByLabelText('Email'));
    await user.type(screen.getByLabelText('Email'), 'not an email');
    await user.type(screen.getByLabelText('Website (optional)'), 'http://tiny.example');
    await send(user);

    expect(await screen.findByText('Must be a valid email address.')).toBeTruthy();
    expect(screen.getByLabelText('Website (optional)').getAttribute('aria-invalid')).toBe('true');
    expect(createSubmission).not.toHaveBeenCalled();
  });

  it('asks for the game’s address when it runs on the developer’s own site', async () => {
    const user = userEvent.setup();
    renderForm();
    await fillIn(user);
    await user.selectOptions(screen.getByLabelText('Game type'), 'EXTERNAL_IFRAME');
    await send(user);

    expect(await screen.findByText('Enter the address where the game runs.')).toBeTruthy();
    expect(createSubmission).not.toHaveBeenCalled();
  });

  it('needs both confirmations ticked', async () => {
    const user = userEvent.setup();
    renderForm();
    await fillIn(user);
    await user.click(screen.getByLabelText(/I have read and agree to the/));
    await send(user);

    expect(await screen.findByText('Agree to the developer terms.')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText(/I have read and agree to the/));
    expect(createSubmission).not.toHaveBeenCalled();
  });

  it('opens the developer terms in a new tab', () => {
    renderForm();
    const link = screen.getByRole('link', { name: 'developer terms (opens in a new tab)' });
    expect(link.getAttribute('href')).toBe('/developer-terms');
    expect(link.getAttribute('target')).toBe('_blank');
  });

  it('sends the form with the terms version, the bot-check token and an Idempotency-Key', async () => {
    const user = userEvent.setup();
    let finish: (value: typeof CREATED) => void = () => undefined;
    vi.mocked(createSubmission).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { onCreated } = renderForm();
    await fillIn(user);
    await send(user);

    const button = await screen.findByRole('button', { name: 'Sending…' });
    expect(button.hasAttribute('disabled')).toBe(true);
    finish(CREATED);
    await vi.waitFor(() => {
      expect(onCreated).toHaveBeenCalledWith({
        ...CREATED,
        email: 'ada@example.test',
        gameTitle: 'Rocket Run',
        gameType: 'PHASER',
      });
    });
    expect(createSubmission).toHaveBeenCalledTimes(1);
    const [body, key] = vi.mocked(createSubmission).mock.calls[0] ?? [];
    expect(body).toMatchObject({
      developerName: 'Tiny Studio',
      proposedCategories: ['Arcade', 'Space'],
      supportedDevices: ['DESKTOP'],
      hasDistributionRights: true,
      acceptedTerms: true,
      termsVersion: 'developer-terms@r1',
      botCheckToken: TOKEN,
    });
    expect(key).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('waits for the bot check before sending', async () => {
    const user = userEvent.setup();
    renderForm(botCheck(null));
    await fillIn(user);
    await send(user);

    expect((await screen.findByRole('alert')).textContent).toBe(BOT_CHECK_PENDING_MESSAGE);
    expect(createSubmission).not.toHaveBeenCalled();
  });

  it('shows the wait of a rate limit, keeps the data, and resets the bot check', async () => {
    const user = userEvent.setup();
    vi.mocked(createSubmission).mockRejectedValue(
      new ApiRateLimitedError(
        errorFields(429, 'SUBMISSION_LIMIT_REACHED', { retryAfterSeconds: 7200 }),
      ),
    );
    const { check } = renderForm();
    await fillIn(user);
    await send(user);

    expect((await screen.findByRole('alert')).textContent).toBe(
      'You have sent as many games from this email address as we accept in one day. Try again in 2 hours.',
    );
    expect(screen.getByLabelText<HTMLInputElement>('Game title').value).toBe('Rocket Run');
    expect(check.reset).toHaveBeenCalledTimes(1);
  });

  it('asks to agree again to changed terms, and sends the new version next time', async () => {
    const user = userEvent.setup();
    vi.mocked(createSubmission)
      .mockRejectedValueOnce(
        new ApiConflictError(
          errorFields(409, 'TERMS_CHANGED', { details: { currentVersion: 'developer-terms@r2' } }),
        ),
      )
      .mockResolvedValueOnce(CREATED);
    renderForm();
    await fillIn(user);
    await send(user);

    const terms = screen.getByLabelText<HTMLInputElement>(/I have read and agree to the/);
    await vi.waitFor(() => {
      expect(terms.checked).toBe(false);
    });
    expect(screen.getAllByText(TERMS_CHANGED_MESSAGE)).toHaveLength(2);
    expect(document.activeElement).toBe(terms);

    await user.click(terms);
    await send(user);
    await vi.waitFor(() => {
      expect(createSubmission).toHaveBeenCalledTimes(2);
    });
    expect(vi.mocked(createSubmission).mock.calls[1]?.[0].termsVersion).toBe('developer-terms@r2');
  });

  it('puts a server validation problem next to its field', async () => {
    const user = userEvent.setup();
    vi.mocked(createSubmission).mockRejectedValue(
      new ApiValidationError(
        errorFields(400, 'VALIDATION_ERROR', {
          details: [{ path: 'body.gameTitle', message: 'This title is taken.' }],
        }),
      ),
    );
    renderForm();
    await fillIn(user);
    await send(user);

    expect(await screen.findByText('This title is taken.')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText('Game title'));
  });
});
