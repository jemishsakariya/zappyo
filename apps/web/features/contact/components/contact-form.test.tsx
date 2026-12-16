import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { BotCheckControl } from '@/features/bot-check';
import { BOT_CHECK_PENDING_MESSAGE } from '@/lib/form-messages';
import { ApiRateLimitedError, ApiValidationError } from '@/services/api-errors';
import { sendContactMessage } from '@/services/contact.service';

import { ContactForm } from './contact-form';

vi.mock('@/services/contact.service', () => ({ sendContactMessage: vi.fn() }));

/** The bot check as the form sees it: a passed check by default, its widget left out. */
const botCheck = vi.hoisted(() => {
  const state: { token: string | null } = { token: 'XXXX.DUMMY.TOKEN.XXXX' };
  return { state, reset: vi.fn() };
});
vi.mock('@/features/bot-check', () => ({
  useBotCheck: (): BotCheckControl => ({
    token: botCheck.state.token,
    status: botCheck.state.token === null ? 'loading' : 'passed',
    reset: botCheck.reset,
    retry: () => undefined,
    placeWidget: () => undefined,
  }),
  BotCheck: () => null,
}));

const SITE_KEY = '1x00000000000000000000AA';
const INQUIRY_TYPES = [
  { key: 'GENERAL', label: 'General question' },
  { key: 'PARTNERSHIP', label: 'Partnerships' },
];
const MARKUP = 'Hello <b>team</b> <script>alert(1)</script> — is this plain text?';

function errorFields(
  code: 'RATE_LIMITED' | 'VALIDATION_ERROR',
  status: number,
  extra: { retryAfterSeconds?: number; details?: unknown } = {},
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

/** The text in an input. */
function inputValue(element: HTMLElement): string {
  return element instanceof HTMLInputElement ? element.value : '';
}

function renderForm() {
  return render(<ContactForm inquiryTypes={INQUIRY_TYPES} botCheckSiteKey={SITE_KEY} />);
}

async function fillIn(user: ReturnType<typeof userEvent.setup>, message = MARKUP): Promise<void> {
  await user.type(screen.getByLabelText('Your name'), 'Ada');
  await user.type(screen.getByLabelText('Your email'), 'ada@example.test');
  await user.selectOptions(screen.getByLabelText('Topic'), 'PARTNERSHIP');
  await user.type(screen.getByLabelText('Subject'), 'Working together');
  await user.type(screen.getByLabelText('Message'), message);
}

function send(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  return user.click(screen.getByRole('button', { name: 'Send message' }));
}

afterEach(() => {
  vi.resetAllMocks();
  botCheck.state.token = 'XXXX.DUMMY.TOKEN.XXXX';
});

describe('ContactForm', () => {
  it('lists the topics from the settings, in their order, after the prompt', () => {
    renderForm();
    const options = Array.from(screen.getByLabelText('Topic').querySelectorAll('option'));
    expect(options.map((option) => [option.value, option.textContent])).toEqual([
      ['', 'Choose a topic'],
      ['GENERAL', 'General question'],
      ['PARTNERSHIP', 'Partnerships'],
    ]);
  });

  it('checks every field with the shared rules and moves focus to the first problem', async () => {
    const user = userEvent.setup();
    renderForm();
    await user.type(screen.getByLabelText('Your email'), 'not an email');
    await user.type(screen.getByLabelText('Message'), 'short');
    await send(user);

    expect(await screen.findByText('Enter your name.')).toBeTruthy();
    expect(screen.getByText('Must be a valid email address.')).toBeTruthy();
    expect(screen.getByText('Choose a topic.')).toBeTruthy();
    expect(screen.getByText('Enter a subject.')).toBeTruthy();
    expect(screen.getByText('Write at least 10 characters.')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText('Your name'));
    expect(screen.getByLabelText('Your name').getAttribute('aria-invalid')).toBe('true');
    expect(sendContactMessage).not.toHaveBeenCalled();
  });

  it('sends the message as typed, markup included, with the token and an Idempotency-Key', async () => {
    const user = userEvent.setup();
    vi.mocked(sendContactMessage).mockResolvedValue();
    renderForm();
    await fillIn(user);
    await send(user);

    const status = await screen.findByRole('status');
    expect(status.textContent).toBe(
      'Thank you. Your message is on its way to the team. We will answer at ada@example.test.',
    );
    expect(sendContactMessage).toHaveBeenCalledWith(
      {
        name: 'Ada',
        email: 'ada@example.test',
        inquiryType: 'PARTNERSHIP',
        subject: 'Working together',
        message: MARKUP,
        botCheckToken: 'XXXX.DUMMY.TOKEN.XXXX',
      },
      expect.stringMatching(/^[0-9a-f-]{36}$/),
    );
    expect(document.querySelector('b, script')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Send another message' }));
    expect(inputValue(screen.getByLabelText('Your name'))).toBe('');
  });

  it('keeps the data and the Idempotency-Key when the same message is retried', async () => {
    const user = userEvent.setup();
    vi.mocked(sendContactMessage)
      .mockRejectedValueOnce(
        new ApiRateLimitedError(errorFields('RATE_LIMITED', 429, { retryAfterSeconds: 1_500 })),
      )
      .mockResolvedValueOnce();
    renderForm();
    await fillIn(user, 'A message long enough to send.');
    await send(user);

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Too many tries. Try again in 25 minutes.',
    );
    expect(inputValue(screen.getByLabelText('Subject'))).toBe('Working together');
    expect(botCheck.reset).toHaveBeenCalledTimes(1);

    await send(user);
    await screen.findByRole('status');
    const [first, second] = vi.mocked(sendContactMessage).mock.calls;
    expect(second?.[1]).toBe(first?.[1]);
  });

  it('makes a new Idempotency-Key when the message changed after a refusal', async () => {
    const user = userEvent.setup();
    vi.mocked(sendContactMessage)
      .mockRejectedValueOnce(new ApiRateLimitedError(errorFields('RATE_LIMITED', 429)))
      .mockResolvedValueOnce();
    renderForm();
    await fillIn(user, 'A message long enough to send.');
    await send(user);
    await screen.findByRole('alert');
    await user.type(screen.getByLabelText('Message'), ' More.');
    await send(user);
    await screen.findByRole('status');
    const [first, second] = vi.mocked(sendContactMessage).mock.calls;
    expect(second?.[1]).not.toBe(first?.[1]);
  });

  it('shows the API’s field problem next to its field', async () => {
    const user = userEvent.setup();
    vi.mocked(sendContactMessage).mockRejectedValue(
      new ApiValidationError(
        errorFields('VALIDATION_ERROR', 400, {
          details: [{ path: 'inquiryType', message: 'Choose one of the listed topics.' }],
        }),
      ),
    );
    renderForm();
    await fillIn(user, 'A message long enough to send.');
    await send(user);

    expect(await screen.findByText('Choose one of the listed topics.')).toBeTruthy();
    expect(screen.getByLabelText('Topic').getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(screen.getByLabelText('Topic'));
  });

  it('waits for the security check before sending', async () => {
    const user = userEvent.setup();
    botCheck.state.token = null;
    renderForm();
    await fillIn(user, 'A message long enough to send.');
    await send(user);

    expect((await screen.findByRole('alert')).textContent).toBe(BOT_CHECK_PENDING_MESSAGE);
    expect(sendContactMessage).not.toHaveBeenCalled();
  });

  it('cannot be sent twice while a send is on its way', async () => {
    const user = userEvent.setup();
    let finish: () => void = () => undefined;
    vi.mocked(sendContactMessage).mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    renderForm();
    await fillIn(user, 'A message long enough to send.');
    await send(user);

    const sending = await screen.findByRole('button', { name: 'Sending…' });
    expect(sending.hasAttribute('disabled')).toBe(true);
    await user.click(sending);
    expect(sendContactMessage).toHaveBeenCalledTimes(1);
    finish();
    await screen.findByRole('status');
  });
});
