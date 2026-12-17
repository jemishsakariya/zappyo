import type { GameReportReason } from '@zappyo/validation';
import { render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import type { JSX } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@zappyo/ui';

import type { BotCheckControl } from '@/features/bot-check';
import { ApiForbiddenError, ApiNotFoundError, ApiRateLimitedError } from '@/services/api-errors';
import { sendGameReport } from '@/services/game-reports.service';

import { REPORT_REASON_LABELS } from '../lib/report-details';
import { GAME_NOT_REPORTABLE_MESSAGE } from './report-game-form';
import { REPORT_SENT_MESSAGE, ReportGameProvider, useReportGame } from './report-game-provider';
import { ReportProblemButton } from './report-problem-button';

vi.mock('@/services/game-reports.service', () => ({ sendGameReport: vi.fn() }));

/** The bot check as the form sees it: a passed check, its widget left out. */
const botCheck = vi.hoisted(() => ({ reset: vi.fn(), mounted: vi.fn() }));
vi.mock('@/features/bot-check', () => ({
  useBotCheck: (): BotCheckControl => ({
    token: 'XXXX.DUMMY.TOKEN.XXXX',
    status: 'passed',
    reset: botCheck.reset,
    retry: () => undefined,
    placeWidget: () => undefined,
  }),
  BotCheck: () => {
    botCheck.mounted();
    return null;
  },
}));

const GAME = {
  slug: 'star-catcher',
  title: 'Star Catcher',
  buildId: '0190f0f0-0000-7000-8000-000000000001',
};

/** Stands in for the player's problem screen, which asks for a report with its own reason. */
function PlayerScreen({ reason }: { reason: GameReportReason }): JSX.Element {
  const report = useReportGame();
  return (
    <button type="button" onClick={() => report?.openReport(reason)}>
      Report from the player
    </button>
  );
}

function renderPage() {
  return render(
    <ToastProvider>
      <ReportGameProvider game={GAME} botCheckSiteKey="1x00000000000000000000AA">
        <PlayerScreen reason="NOT_LOADING" />
        <ReportProblemButton />
      </ReportGameProvider>
      <button type="button">Outside</button>
    </ToastProvider>,
  );
}

function rateLimited(retryAfterSeconds: number): ApiRateLimitedError {
  return new ApiRateLimitedError({
    status: 429,
    code: 'RATE_LIMITED',
    message: 'API text',
    requestId: null,
    details: null,
    retryAfterSeconds,
  });
}

function radio(label: string): HTMLInputElement {
  const element = screen.getByRole('radio', { name: label });
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`${label} is not a radio button.`);
  }
  return element;
}

/**
 * Opens the dialog with the named button and waits for it: its code loads on the first opening
 * (P8-FE-02).
 */
async function openFrom(
  user: ReturnType<typeof userEvent.setup>,
  buttonName: string,
): Promise<HTMLElement> {
  await user.click(screen.getByRole('button', { name: buttonName }));
  return screen.findByRole('dialog', { name: 'Report a problem' });
}

afterEach(() => {
  vi.resetAllMocks();
});

describe('ReportGameDialog', () => {
  it('lists every reason of the contract and loads the bot check only once it opens', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(botCheck.mounted).not.toHaveBeenCalled();
    const dialog = await openFrom(user, 'Report a problem');
    expect(
      within(dialog)
        .getAllByRole('radio')
        .map((input) => input.getAttribute('value')),
    ).toEqual(Object.keys(REPORT_REASON_LABELS));
    expect(within(dialog).getByText('Tell us what is wrong with Star Catcher.')).toBeTruthy();
    expect(
      within(dialog)
        .getAllByRole('radio')
        .some((input) => radioIsChecked(input)),
    ).toBe(false);
    expect(botCheck.mounted).toHaveBeenCalled();
  });

  it('needs a reason before it sends', async () => {
    const user = userEvent.setup();
    renderPage();
    await openFrom(user, 'Report a problem');
    await user.click(screen.getByRole('button', { name: 'Send report' }));

    expect(await screen.findByText('Choose what is wrong.')).toBeTruthy();
    expect(sendGameReport).not.toHaveBeenCalled();
  });

  it('opens from the player with "Game not loading" chosen', async () => {
    const user = userEvent.setup();
    renderPage();
    await openFrom(user, 'Report from the player');
    expect(radio('Game not loading').checked).toBe(true);
  });

  it('keeps focus inside, closes on Esc and gives focus back to the button that opened it', async () => {
    const user = userEvent.setup();
    renderPage();
    const opener = screen.getByRole('button', { name: 'Report from the player' });
    const dialog = await openFrom(user, 'Report from the player');
    expect(dialog.contains(document.activeElement)).toBe(true);

    for (let step = 0; step < 14; step += 1) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await user.tab({ shift: true });
    expect(dialog.contains(document.activeElement)).toBe(true);

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('sends the game, its build, the page and the window size, then confirms with a toast', async () => {
    const user = userEvent.setup();
    vi.mocked(sendGameReport).mockResolvedValue();
    renderPage();
    await openFrom(user, 'Report a problem');
    await user.click(radio('Broken controls'));
    await user.type(screen.getByLabelText('Details (optional)'), 'Space does <b>nothing</b>.');
    await user.type(screen.getByLabelText('Your email (optional)'), 'ada@example.test');
    await user.click(screen.getByRole('button', { name: 'Send report' }));

    expect(await screen.findByText(REPORT_SENT_MESSAGE)).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sendGameReport).toHaveBeenCalledWith(
      'star-catcher',
      {
        reason: 'BROKEN_CONTROLS',
        message: 'Space does <b>nothing</b>.',
        reporterEmail: 'ada@example.test',
        buildId: GAME.buildId,
        pageUrl: `${window.location.origin}${window.location.pathname}`,
        viewport: `${String(window.innerWidth)}x${String(window.innerHeight)}`,
        botCheckToken: 'XXXX.DUMMY.TOKEN.XXXX',
      },
      expect.stringMatching(/^[0-9a-f-]{36}$/),
    );
  });

  it('shows the wait of a rate limit and keeps the answers, with the same key on a retry', async () => {
    const user = userEvent.setup();
    vi.mocked(sendGameReport).mockRejectedValueOnce(rateLimited(600)).mockResolvedValueOnce();
    renderPage();
    await openFrom(user, 'Report from the player');
    await user.type(screen.getByLabelText('Details (optional)'), 'Black screen.');
    await user.click(screen.getByRole('button', { name: 'Send report' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Too many tries. Try again in 10 minutes.',
    );
    expect(radio('Game not loading').checked).toBe(true);
    expect(botCheck.reset).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Send report' }));
    expect(await screen.findByText(REPORT_SENT_MESSAGE)).toBeTruthy();
    const [first, second] = vi.mocked(sendGameReport).mock.calls;
    expect(second?.[2]).toBe(first?.[2]);
  });

  it('says so when the game can no longer be reported', async () => {
    const user = userEvent.setup();
    vi.mocked(sendGameReport).mockRejectedValue(
      new ApiNotFoundError({
        status: 404,
        code: 'NOT_FOUND',
        message: 'API text',
        requestId: null,
        details: null,
        retryAfterSeconds: null,
      }),
    );
    renderPage();
    await openFrom(user, 'Report from the player');
    await user.click(screen.getByRole('button', { name: 'Send report' }));
    expect((await screen.findByRole('alert')).textContent).toBe(GAME_NOT_REPORTABLE_MESSAGE);
  });

  it('says so when an admin switched reports off after the page was drawn', async () => {
    const user = userEvent.setup();
    vi.mocked(sendGameReport).mockRejectedValue(
      new ApiForbiddenError({
        status: 403,
        code: 'FEATURE_DISABLED',
        message: 'API text',
        requestId: null,
        details: null,
        retryAfterSeconds: null,
      }),
    );
    renderPage();
    await openFrom(user, 'Report from the player');
    await user.click(screen.getByRole('button', { name: 'Send report' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Reporting problems is switched off right now.',
    );
  });
});

describe('ReportProblemButton', () => {
  it('draws nothing outside the game page’s provider', () => {
    const { container } = render(<ReportProblemButton />);
    expect(container.textContent).toBe('');
  });
});

function radioIsChecked(element: HTMLElement): boolean {
  return element instanceof HTMLInputElement && element.checked;
}
