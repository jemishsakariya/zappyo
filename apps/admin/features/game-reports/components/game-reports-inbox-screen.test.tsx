import { screen, waitFor, within } from '@testing-library/react';
import type {
  AdminGameReport,
  AdminGameReportListItem,
  ListGameReportsQuery,
  PermissionKey,
  UpdateInboxItemBody,
} from '@zappyo/validation';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { toast } from '@/components/feedback/toast-store';
import type { ListResult } from '@/services/api-client';
import { ApiError } from '@/services/api-error';
import { renderInPanel } from '@/test/admin-users-samples';
import { attributeOf, textOf } from '@/test/dom-text';
import { inboxPage, sampleGameReport, sampleInboxEvent } from '@/test/inbox-samples';
import { memoryRouter } from '@/test/memory-router';

import { GameReportsInboxScreen } from './game-reports-inbox-screen';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  listGameReports:
    vi.fn<(params: ListGameReportsQuery) => Promise<ListResult<AdminGameReportListItem>>>(),
  getGameReport: vi.fn<(id: string) => Promise<AdminGameReport>>(),
  updateGameReport: vi.fn<(id: string, body: UpdateInboxItemBody) => Promise<AdminGameReport>>(),
  disableGame: vi.fn<(gameId: string, reason: string) => Promise<void>>(),
}));
vi.mock('../api/game-reports.api', () => api);

const MANAGER: PermissionKey[] = ['reports.manage', 'games.publish'];

let stored: AdminGameReport[] = [];

function renderScreen(permissions: PermissionKey[] = MANAGER): ReturnType<typeof renderInPanel> {
  return renderInPanel(<GameReportsInboxScreen />, { permissions });
}

async function openDrawer(reportId = 'report-1'): Promise<HTMLElement> {
  memoryRouter.reset(`/inbox/game-reports?open=${reportId}`);
  return screen.findByRole('dialog', { name: /^Report about/ });
}

beforeEach(() => {
  memoryRouter.reset('/inbox/game-reports');
  toast.clear();
  stored = [
    sampleGameReport({ similarOpenCount: 2 }),
    sampleGameReport({
      id: 'report-2',
      reason: 'NOT_LOADING',
      priority: 'NORMAL',
      status: 'IN_PROGRESS',
      similarOpenCount: 2,
    }),
    sampleGameReport({
      id: 'report-3',
      game: {
        id: 'game-2',
        title: 'Puzzle Pop',
        slug: 'puzzle-pop',
        status: 'PUBLISHED',
        isDisabled: true,
      },
      reason: 'OTHER',
      priority: 'LOW',
      similarOpenCount: 1,
    }),
  ];
  api.listGameReports
    .mockReset()
    .mockImplementation((params) => Promise.resolve(inboxPage(stored, params)));
  api.getGameReport.mockReset().mockImplementation((id) => {
    const found = stored.find((report) => report.id === id);
    return found === undefined
      ? Promise.reject(
          new ApiError({ status: 404, code: 'NOT_FOUND', message: 'Gone.', requestId: 'req-1' }),
        )
      : Promise.resolve(found);
  });
  api.updateGameReport.mockReset();
  api.disableGame.mockReset();
});

describe('the game reports table', () => {
  it('shows a loading state, then each open report with its game, reason and the game’s open count', async () => {
    renderScreen();
    expect(screen.getByText('Loading the game reports')).toBeDefined();
    const rows = await screen.findAllByRole('button', { name: 'Rocket Run' });
    expect(rows).toHaveLength(2);
    const first = rows[0]?.closest('tr');
    expect(textOf(first)).toContain('Copyright');
    expect(textOf(first)).toContain('High');
    expect(
      attributeOf(within(first ?? document.body).getByLabelText('2 open reports'), 'aria-label'),
    ).toBe('2 open reports');
    const disabled = (await screen.findByRole('button', { name: 'Puzzle Pop' })).closest('tr');
    expect(textOf(disabled)).toContain('Disabled');
    expect(textOf(disabled)).toContain('1');
    expect(api.listGameReports).toHaveBeenLastCalledWith(
      { page: 1, pageSize: 24, status: 'OPEN', sort: '-createdAt' },
      expect.anything(),
    );
  });

  it('shows the error state with the request id', async () => {
    api.listGameReports.mockRejectedValue(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Down.', requestId: 'req-9' }),
    );
    renderScreen();
    expect(await screen.findByText('We could not load the game reports')).toBeDefined();
    expect(screen.getByText(/req-9/)).toBeDefined();
  });

  it('shows the empty state when nothing is open', async () => {
    stored = [];
    renderScreen();
    expect(await screen.findByText('No open reports')).toBeDefined();
  });
});

describe('a report’s drawer', () => {
  it('shows the report as text with links to the game editor and the public page', async () => {
    renderScreen();
    const drawer = await openDrawer();
    await within(drawer).findByText('This is <b>my</b> game.');
    expect(drawer.querySelector('b')).toBeNull();
    expect(
      attributeOf(within(drawer).getByRole('link', { name: 'Open the game editor' }), 'href'),
    ).toBe('/games/game-1');
    expect(attributeOf(within(drawer).getByRole('link', { name: /Public page/ }), 'href')).toBe(
      'https://site.example.test/games/rocket-run',
    );
    expect(textOf(drawer)).toContain('owner@example.test');
    expect(textOf(drawer)).toContain('1280x720');
  });

  it('hides Hide game from an admin without games.publish', async () => {
    renderScreen(['reports.manage']);
    const drawer = await openDrawer();
    await within(drawer).findByText('This is <b>my</b> game.');
    expect(within(drawer).queryByRole('button', { name: 'Hide game' })).toBeNull();
  });

  it('says the game is disabled instead of offering Hide game, and has no public page link', async () => {
    renderScreen();
    const drawer = await openDrawer('report-3');
    expect(await within(drawer).findByText(/This game is disabled/)).toBeDefined();
    expect(within(drawer).queryByRole('button', { name: 'Hide game' })).toBeNull();
    expect(within(drawer).queryByRole('link', { name: /Public page/ })).toBeNull();
  });

  it('hides the game with a required reason, then resolves the report with the same reason', async () => {
    api.disableGame.mockResolvedValue(undefined);
    api.updateGameReport.mockImplementation((id, body) => {
      const saved = sampleGameReport({
        id,
        status: 'RESOLVED',
        game: { ...sampleGameReport().game, isDisabled: true },
        updatedAt: '2026-12-15T12:00:00.000Z',
        events: [
          sampleInboxEvent({
            kind: 'STATUS',
            fromValue: 'NEW',
            toValue: 'RESOLVED',
            message: body.note ?? '',
          }),
        ],
      });
      stored = stored.map((report) => (report.id === id ? saved : report));
      return Promise.resolve(saved);
    });
    const user = renderScreen();
    const drawer = await openDrawer();
    await user.click(await within(drawer).findByRole('button', { name: 'Hide game' }));
    const confirm = await screen.findByRole('alertdialog', { name: 'Hide “Rocket Run” now?' });
    const hide = within(confirm).getByRole('button', { name: 'Hide game' });
    expect(attributeOf(hide, 'disabled')).toBe('');
    await user.type(within(confirm).getByRole('textbox', { name: 'Reason (required)' }), '  ');
    expect(attributeOf(hide, 'disabled')).toBe('');
    await user.type(
      within(confirm).getByRole('textbox', { name: 'Reason (required)' }),
      'Copyright claim',
    );
    await user.click(hide);
    await waitFor(() => {
      expect(api.updateGameReport).toHaveBeenCalledWith('report-1', {
        status: 'RESOLVED',
        note: 'Copyright claim',
        updatedAt: '2026-12-15T09:00:00.000Z',
      });
    });
    expect(api.disableGame).toHaveBeenCalledWith('game-1', 'Copyright claim');
    expect(api.disableGame.mock.invocationCallOrder[0]).toBeLessThan(
      api.updateGameReport.mock.invocationCallOrder[0] ?? 0,
    );
    expect(await within(drawer).findByText(/This game is disabled/)).toBeDefined();
    const history = within(drawer).getByRole('list', { name: 'History' });
    expect(textOf(history)).toContain('Copyright claim');
  });

  it('offers to update the report again when only the game was hidden', async () => {
    api.disableGame.mockResolvedValue(undefined);
    api.updateGameReport.mockRejectedValueOnce(
      new ApiError({
        status: 503,
        code: 'SERVICE_UNAVAILABLE',
        message: 'Try again.',
        requestId: 'req-2',
      }),
    );
    const user = renderScreen();
    const drawer = await openDrawer();
    await user.click(await within(drawer).findByRole('button', { name: 'Hide game' }));
    const confirm = await screen.findByRole('alertdialog', { name: 'Hide “Rocket Run” now?' });
    await user.type(within(confirm).getByRole('textbox', { name: 'Reason (required)' }), 'Stolen');
    await user.click(within(confirm).getByRole('button', { name: 'Hide game' }));
    expect(
      await within(drawer).findByText('The game is hidden, but the report was not updated.'),
    ).toBeDefined();
    expect(textOf(drawer)).toContain('req-2');
    api.updateGameReport.mockResolvedValueOnce(sampleGameReport({ status: 'RESOLVED' }));
    await user.click(within(drawer).getByRole('button', { name: 'Update the report again' }));
    await waitFor(() => {
      expect(api.updateGameReport).toHaveBeenCalledTimes(2);
    });
    expect(api.updateGameReport).toHaveBeenLastCalledWith('report-1', {
      status: 'RESOLVED',
      note: 'Stolen',
      updatedAt: '2026-12-15T09:00:00.000Z',
    });
    expect(api.disableGame).toHaveBeenCalledTimes(1);
  });
});
