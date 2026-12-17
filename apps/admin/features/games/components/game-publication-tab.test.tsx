import { fireEvent, screen, within } from '@testing-library/react';
import type { AdminGame, PermissionKey, PublishCheck } from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { scheduleTimeProblem } from '@/components/feedback/schedule-dialog';
import { BreadcrumbsProvider } from '@/components/layout/breadcrumbs';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { sampleSeoMetadata } from '@/test/seo-samples';
import { attributeOf } from '@/test/dom-text';
import { sampleAdminGame } from '@/test/game-samples';
import { memoryRouter } from '@/test/memory-router';

import { GameEditorShell } from './game-editor-shell';
import { GamePublicationTab } from './game-publication-tab';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  getGame: vi.fn<(gameId: string) => Promise<AdminGame>>(),
  getPublishCheck: vi.fn<(gameId: string) => Promise<PublishCheck>>(),
  changeGameStatus: vi.fn<(gameId: string, change: string) => Promise<AdminGame>>(),
  scheduleGame: vi.fn<(gameId: string, publishAt: string) => Promise<AdminGame>>(),
  setGameDisabled:
    vi.fn<(gameId: string, isDisabled: boolean, reason: string) => Promise<AdminGame>>(),
  listGames: vi.fn(),
}));
vi.mock('../api/games.api', () => api);

// The SEO card reads its own route (tested with the card): here, a page with no SEO fields yet.
const seoApi = vi.hoisted(() => ({ getSeoMetadata: vi.fn(), saveSeoMetadata: vi.fn() }));
vi.mock('@/features/seo/api/seo.api', () => seoApi);

const PUBLISHERS: readonly PermissionKey[] = ['games.view', 'games.edit', 'games.publish'];
const READY: PublishCheck = { isReady: true, missing: [] };
const GAME = sampleAdminGame();

async function renderTab(
  game: AdminGame = GAME,
  permissions: readonly PermissionKey[] = PUBLISHERS,
): Promise<ReturnType<typeof renderInPanel>> {
  api.getGame.mockResolvedValue(game);
  const user = renderInPanel(
    <BreadcrumbsProvider>
      <GameEditorShell gameId={game.id}>
        <GamePublicationTab />
      </GameEditorShell>
    </BreadcrumbsProvider>,
    { permissions },
  );
  await screen.findByRole('region', { name: 'Publish checklist' });
  return user;
}

/** What the tab says about a refusal, above the checklist. */
function noticeOf(): Promise<HTMLElement> {
  return within(screen.getByRole('region', { name: 'Publish checklist' })).findByRole('alert');
}

function actionNames(): string[] {
  const group = screen.queryByRole('group', { name: 'Status actions' });
  return group === null
    ? []
    : within(group)
        .getAllByRole('button')
        .map((button) => button.textContent);
}

function requiredLine(label: string): HTMLElement {
  const list = screen.getByRole('list', { name: 'Required to publish' });
  const line = within(list)
    .getAllByRole('listitem')
    .find((item) => item.textContent.includes(label));
  if (line === undefined) {
    throw new Error(`No checklist line ${label}`);
  }
  return line;
}

beforeEach(() => {
  seoApi.getSeoMetadata.mockReset().mockResolvedValue(sampleSeoMetadata({ entityType: 'game' }));
  memoryRouter.reset(`/games/${GAME.id}/publication`);
  for (const mock of Object.values(api)) {
    mock.mockReset();
  }
  api.getPublishCheck.mockResolvedValue(READY);
});

describe('the publish checklist', () => {
  it('links each missing line to the tab that fixes it, and keeps Publish off', async () => {
    api.getPublishCheck.mockResolvedValue({ isReady: false, missing: ['icon', 'activeBuild'] });
    await renderTab();
    const icon = await screen.findByText('Icon and thumbnail');
    expect(icon).toBeTruthy();
    expect(
      within(requiredLine('Icon and thumbnail'))
        .getByRole('link', { name: 'Fix on the Media tab' })
        .getAttribute('href'),
    ).toBe(`/games/${GAME.id}/media`);
    expect(
      within(requiredLine('A ready active build'))
        .getByRole('link', { name: 'Fix on the Builds tab' })
        .getAttribute('href'),
    ).toBe(`/games/${GAME.id}/builds`);
    expect(within(requiredLine('Title and slug')).queryByRole('link')).toBeNull();
    expect(within(requiredLine('Title and slug')).getByText('Done')).toBeTruthy();

    const publish = screen.getByRole('button', { name: 'Publish' });
    expect(publish.hasAttribute('disabled')).toBe(true);
    expect(screen.getByRole('button', { name: 'Schedule' }).hasAttribute('disabled')).toBe(true);
    const reason = document.getElementById(attributeOf(publish, 'aria-describedby') ?? '');
    expect(reason?.textContent).toBe('Complete every required line of the checklist first.');
    // Actions that do not put the game live stay on.
    expect(screen.getByRole('button', { name: 'Archive' }).hasAttribute('disabled')).toBe(false);
  });

  it('shows the recommended lines as hints with a link', async () => {
    await renderTab(GAME, ['games.view', 'games.publish']);
    const hints = await screen.findByRole('list', { name: 'Recommended' });
    expect(within(hints).getAllByText('Recommended, not required')).toHaveLength(3);
    // Without the right to see the SEO fields, they are neither read nor hinted.
    expect(seoApi.getSeoMetadata).not.toHaveBeenCalled();
    expect(
      within(hints)
        .getAllByRole('link', { name: 'Add on the Content tab' })[0]
        ?.getAttribute('href'),
    ).toBe(`/games/${GAME.id}/content`);
  });

  it('hints at a meta title and description on the SEO tab when the game has none (P4-AD-02)', async () => {
    seoApi.getSeoMetadata.mockResolvedValue(
      sampleSeoMetadata({ entityType: 'game', metaTitle: 'Race now', metaDescription: null }),
    );
    await renderTab(GAME, ['games.view', 'games.edit']);
    const hints = await screen.findByRole('list', { name: 'Recommended' });
    await within(hints).findByText('A meta description');
    expect(within(hints).getAllByRole('listitem').at(-2)?.textContent).toContain('Done');
    expect(
      within(hints).getByRole('link', { name: 'Add on the SEO tab' }).getAttribute('href'),
    ).toBe(`/games/${GAME.id}/seo`);
  });

  it('says when the checklist cannot be read, and Publish stays off', async () => {
    api.getPublishCheck.mockRejectedValue(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Down', requestId: null }),
    );
    await renderTab();
    expect(await screen.findByText('We could not load the checklist')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Publish' }).hasAttribute('disabled')).toBe(true);
  });
});

describe('the status actions', () => {
  it.each([
    ['DRAFT', ['Publish', 'Schedule', 'Send for review', 'Archive', 'Disable']],
    ['SCHEDULED', ['Publish', 'Schedule', 'Cancel schedule', 'Archive', 'Disable']],
    ['PUBLISHED', ['Hide', 'Archive', 'Disable']],
    ['ARCHIVED', ['Publish', 'Schedule', 'Disable']],
  ] as const)('offers from %s only %j', async (status, names) => {
    await renderTab(sampleAdminGame({ status }));
    expect(actionNames()).toEqual(names);
  });

  it('offers only Send for review with Edit games alone', async () => {
    await renderTab(GAME, ['games.view', 'games.edit']);
    expect(actionNames()).toEqual(['Send for review']);
  });

  it('says why nothing is offered without the permissions, or in the bin', async () => {
    await renderTab(GAME, ['games.view']);
    expect(actionNames()).toEqual([]);
    expect(
      screen.getByText('Changing the status needs the Publish games permission.'),
    ).toBeTruthy();
  });

  it('offers nothing for a game in the bin', async () => {
    await renderTab(sampleAdminGame({ deletedAt: '2026-12-11T10:00:00.000Z' }));
    expect(actionNames()).toEqual([]);
    expect(
      screen.getByText('This game is in the bin, so its status cannot change. Restore it first.'),
    ).toBeTruthy();
  });

  it('publishes after the confirm, and the header follows the game the API answers', async () => {
    api.changeGameStatus.mockResolvedValue({
      ...GAME,
      status: 'PUBLISHED',
      publishedAt: '2026-12-12T10:00:00.000Z',
    });
    const user = await renderTab();
    await user.click(await screen.findByRole('button', { name: 'Publish' }));
    const dialog = await screen.findByRole('alertdialog', { name: "Publish 'Car Racing'?" });
    expect(within(dialog).getByText('It will be visible to everyone.')).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Publish game' }));

    expect(api.changeGameStatus).toHaveBeenCalledWith(GAME.id, 'publish');
    expect(await screen.findByText('Game published')).toBeTruthy();
    expect(await screen.findByRole('link', { name: /View on site/ })).toBeTruthy();
    expect(actionNames()).toEqual(['Hide', 'Archive', 'Disable']);
  });

  it.each([
    ['Hide', 'PUBLISHED', 'unpublish', "Hide 'Car Racing'?", 'Hide game', 'Game hidden'],
    ['Archive', 'DRAFT', 'archive', "Archive 'Car Racing'?", 'Archive game', 'Game archived'],
    [
      'Send for review',
      'DRAFT',
      'submit-for-review',
      "Send 'Car Racing' for review?",
      'Send for review',
      'Sent for review',
    ],
    [
      'Cancel schedule',
      'SCHEDULED',
      'cancel-schedule',
      "Cancel the scheduled publish of 'Car Racing'?",
      'Cancel schedule',
      'Schedule cancelled',
    ],
  ] as const)(
    '%s asks first, then sends %s',
    async (button, status, change, title, confirmLabel, done) => {
      const game = sampleAdminGame({ status });
      api.changeGameStatus.mockResolvedValue(game);
      const user = await renderTab(game);
      await user.click(await screen.findByRole('button', { name: button }));
      const dialog = await screen.findByRole('alertdialog', { name: title });
      await user.click(within(dialog).getByRole('button', { name: confirmLabel }));
      expect(api.changeGameStatus).toHaveBeenCalledWith(game.id, change);
      expect(await screen.findByText(done)).toBeTruthy();
    },
  );

  it('marks the lines a refused publish names, with the checklist read again', async () => {
    const user = await renderTab();
    api.getPublishCheck.mockResolvedValue({ isReady: false, missing: ['thumbnail'] });
    api.changeGameStatus.mockRejectedValue(
      new ApiError({
        status: 422,
        code: 'GAME_NOT_READY',
        message: 'This game is not ready to publish.',
        requestId: null,
        details: { isReady: false, missing: ['thumbnail'] },
      }),
    );
    await user.click(await screen.findByRole('button', { name: 'Publish' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Publish game' }));

    expect((await noticeOf()).textContent).toBe(
      'Publishing was refused: the game is not ready. The lines marked below are missing.',
    );
    expect(screen.queryByRole('alertdialog')).toBeNull();
    const line = requiredLine('Icon and thumbnail');
    expect(line.hasAttribute('data-refused')).toBe(true);
    expect(within(line).getByText('Missing')).toBeTruthy();
    expect(
      within(line).getByRole('link', { name: 'Fix on the Media tab' }).getAttribute('href'),
    ).toBe(`/games/${GAME.id}/media`);
    expect(requiredLine('Title and slug').hasAttribute('data-refused')).toBe(false);
    expect(screen.getByRole('button', { name: 'Publish' }).hasAttribute('disabled')).toBe(true);
    expect(api.getPublishCheck.mock.calls.length).toBeGreaterThan(1);

    // The next action that goes through clears the mark and the notice; the line stays missing.
    api.changeGameStatus.mockReset().mockResolvedValue({ ...GAME, status: 'IN_REVIEW' });
    await user.click(screen.getByRole('button', { name: 'Send for review' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Send for review',
      }),
    );
    expect(await screen.findByText('Sent for review')).toBeTruthy();
    await vi.waitFor(() => {
      expect(requiredLine('Icon and thumbnail').hasAttribute('data-refused')).toBe(false);
    });
    expect(within(requiredLine('Icon and thumbnail')).getByText('Missing')).toBeTruthy();
    expect(
      within(screen.getByRole('region', { name: 'Publish checklist' })).queryByRole('alert'),
    ).toBeNull();
  });

  it('reads the game again when someone changed it first', async () => {
    const user = await renderTab();
    api.changeGameStatus.mockRejectedValue(
      new ApiError({
        status: 409,
        code: 'INVALID_STATE_TRANSITION',
        message: 'This game is already published.',
        requestId: null,
      }),
    );
    api.getGame.mockResolvedValue({ ...GAME, status: 'PUBLISHED' });
    await user.click(await screen.findByRole('button', { name: 'Publish' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Publish game' }),
    );

    expect((await noticeOf()).textContent).toBe(
      'This game was changed by someone else. The page has been refreshed.',
    );
    await vi.waitFor(() => {
      expect(actionNames()).toEqual(['Hide', 'Archive', 'Disable']);
    });
  });

  it('gives the API’s words when the game was disabled meanwhile, and offers Enable', async () => {
    const user = await renderTab();
    api.changeGameStatus.mockRejectedValue(
      new ApiError({
        status: 409,
        code: 'INVALID_STATE_TRANSITION',
        message: 'This game is disabled. Enable it before publishing it.',
        requestId: null,
      }),
    );
    api.getGame.mockResolvedValue({ ...GAME, isDisabled: true });
    await user.click(await screen.findByRole('button', { name: 'Publish' }));
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Publish game' }),
    );

    expect((await noticeOf()).textContent).toBe(
      'This game is disabled. Enable it before publishing it.',
    );
    await vi.waitFor(() => {
      expect(actionNames()).toContain('Enable');
    });
    expect(screen.getByRole('button', { name: 'Publish' }).hasAttribute('disabled')).toBe(true);
  });

  it('keeps the dialog open with the reason when the API fails otherwise', async () => {
    const user = await renderTab();
    api.changeGameStatus.mockRejectedValue(
      new ApiError({
        status: 503,
        code: 'SERVICE_UNAVAILABLE',
        message: 'Try again in a moment.',
        requestId: null,
      }),
    );
    await user.click(await screen.findByRole('button', { name: 'Publish' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Publish game' }));
    expect((await within(dialog).findByRole('alert')).textContent).toBe('Try again in a moment.');
  });
});

describe('scheduling', () => {
  it('needs a time in the future', () => {
    const now = Date.parse('2026-12-12T10:00:00.000Z');
    expect(scheduleTimeProblem(null, now)).toBe('Choose the date and time to publish.');
    expect(scheduleTimeProblem('2026-12-12T10:00:00.000Z', now)).toBe(
      'Choose a time in the future.',
    );
    expect(scheduleTimeProblem('2026-12-12T10:01:00.000Z', now)).toBeNull();
  });

  it('sends the chosen local time as an ISO time, and says when it will go live', async () => {
    const publishAt = new Date('2030-01-02T10:30').toISOString();
    api.scheduleGame.mockResolvedValue({
      ...GAME,
      status: 'SCHEDULED',
      scheduledPublishAt: publishAt,
    });
    const user = await renderTab();
    await user.click(await screen.findByRole('button', { name: 'Schedule' }));
    const dialog = await screen.findByRole('alertdialog', { name: "Schedule 'Car Racing'?" });
    const confirm = within(dialog).getByRole('button', { name: 'Schedule publishing' });
    expect(confirm.hasAttribute('disabled')).toBe(true);
    const field = within(dialog).getByLabelText('Publish on');
    expect(within(dialog).getByText(/^Your time zone: /)).toBeTruthy();

    fireEvent.change(field, { target: { value: '2020-01-02T10:30' } });
    expect(within(dialog).getByText('Choose a time in the future.')).toBeTruthy();
    expect(attributeOf(field, 'aria-invalid')).toBe('true');
    expect(confirm.hasAttribute('disabled')).toBe(true);

    fireEvent.change(field, { target: { value: '2030-01-02T10:30' } });
    expect(within(dialog).queryByText('Choose a time in the future.')).toBeNull();
    await user.click(confirm);

    expect(api.scheduleGame).toHaveBeenCalledWith(GAME.id, publishAt);
    expect(await screen.findByText(/^Publish scheduled for 2 January 2030 at 10:30/)).toBeTruthy();
    expect(screen.getByText(/^Scheduled: it will be published on 2 January 2030/)).toBeTruthy();
  });

  it('moves the time of a scheduled game, starting from it', async () => {
    const scheduledAt = new Date('2030-01-02T10:30').toISOString();
    const user = await renderTab(
      sampleAdminGame({ status: 'SCHEDULED', scheduledPublishAt: scheduledAt }),
    );
    await user.click(await screen.findByRole('button', { name: 'Schedule' }));
    const dialog = await screen.findByRole('alertdialog', {
      name: "Change when 'Car Racing' is published?",
    });
    expect(within(dialog).getByLabelText('Publish on')).toHaveProperty('value', '2030-01-02T10:30');
  });
});

describe('the emergency switch', () => {
  it('disables the game with the reason, which is required', async () => {
    api.setGameDisabled.mockResolvedValue({ ...GAME, isDisabled: true });
    const user = await renderTab();
    await user.click(await screen.findByRole('button', { name: 'Disable' }));
    const dialog = await screen.findByRole('alertdialog', { name: "Disable 'Car Racing' now?" });
    const confirm = within(dialog).getByRole('button', { name: 'Disable game' });
    expect(confirm.hasAttribute('disabled')).toBe(true);
    await user.type(within(dialog).getByLabelText('Reason (required)'), '   ');
    expect(confirm.hasAttribute('disabled')).toBe(true);
    await user.type(within(dialog).getByLabelText('Reason (required)'), 'Crashes on phones ');
    await user.click(confirm);

    expect(api.setGameDisabled).toHaveBeenCalledWith(GAME.id, true, 'Crashes on phones');
    expect(await screen.findByText('Game disabled')).toBeTruthy();
    expect(
      screen.getByText(
        'Disabled: the game does not load for players, whatever its status, until it is enabled.',
      ),
    ).toBeTruthy();
    expect(actionNames()).toContain('Enable');
    expect(screen.getByRole('button', { name: 'Publish' }).hasAttribute('disabled')).toBe(true);
  });

  it('enables a disabled game with the reason', async () => {
    const disabled = sampleAdminGame({ isDisabled: true });
    api.setGameDisabled.mockResolvedValue({ ...disabled, isDisabled: false });
    const user = await renderTab(disabled);
    await user.click(await screen.findByRole('button', { name: 'Enable' }));
    const dialog = await screen.findByRole('alertdialog', { name: "Enable 'Car Racing' again?" });
    await user.type(within(dialog).getByLabelText('Reason (required)'), 'Fixed');
    await user.click(within(dialog).getByRole('button', { name: 'Enable game' }));
    expect(api.setGameDisabled).toHaveBeenCalledWith(disabled.id, false, 'Fixed');
    expect(await screen.findByText('Game enabled')).toBeTruthy();
  });
});
