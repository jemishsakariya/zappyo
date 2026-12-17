import { cleanup, screen, waitFor, within } from '@testing-library/react';
import type { AdminDashboard, PermissionKey } from '@zappyo/validation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { WAITING_FOR_PROVIDER_TEXT } from '@/features/ads';
import { ApiError } from '@/services/api-error';
import { textOf } from '@/test/dom-text';
import { renderInPanel } from '@/test/admin-users-samples';
import {
  AUDIT_ENTRY_ID,
  everyDashboardPart,
  POPULAR_GAME_ID,
  sampleActivity,
  sampleDashboard,
} from '@/test/dashboard-samples';
import { memoryRouter } from '@/test/memory-router';

import type { DashboardRange } from '../api/dashboard.api';
import { FullDashboard } from './full-dashboard';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({
  getDashboard: vi.fn<(range: DashboardRange) => Promise<AdminDashboard>>(),
}));
vi.mock('../api/dashboard.api', () => api);

/** Every permission a Phase 7 card needs. */
const EVERY_PART: readonly PermissionKey[] = [
  'dashboard.view',
  'games.view',
  'analytics.view',
  'submissions.view',
  'settings.manage',
  'audit-logs.view',
  'ads.view',
];

function card(name: string): HTMLElement {
  return screen.getByRole('region', { name });
}

function section(name: string): HTMLElement | null {
  return screen.queryByRole('region', { name });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-17T12:00:00.000Z'));
  memoryRouter.reset('/');
  api.getDashboard.mockReset();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('FullDashboard', () => {
  it('says it is loading while the dashboard comes', () => {
    api.getDashboard.mockReturnValue(new Promise(() => undefined));
    renderInPanel(<FullDashboard />, { permissions: EVERY_PART });
    expect(
      screen
        .getAllByRole('status')
        .some((status) => status.textContent === 'Loading the dashboard'),
    ).toBe(true);
  });

  it('shows the failure once with its request id, and Try again loads the dashboard', async () => {
    api.getDashboard.mockRejectedValueOnce(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Boom', requestId: 'req-9' }),
    );
    api.getDashboard.mockResolvedValueOnce(sampleDashboard());
    const user = renderInPanel(<FullDashboard />, { permissions: EVERY_PART });
    expect(
      await screen.findByRole('heading', { name: 'We could not load the dashboard' }),
    ).toBeDefined();
    expect(screen.getAllByRole('heading', { name: /We could not load/ })).toHaveLength(1);
    expect(document.body.textContent).toContain('req-9');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(card('Games by status')).toBeDefined();
    });
    expect(api.getDashboard).toHaveBeenCalledTimes(2);
  });

  it('shows only the games and builds to an admin without any Phase 7 permission', async () => {
    api.getDashboard.mockResolvedValue(sampleDashboard({ recentBuilds: null }));
    renderInPanel(<FullDashboard />, { permissions: ['dashboard.view'] });
    expect(await screen.findByRole('region', { name: 'Games by status' })).toBeDefined();
    expect(section('Activity')).toBeNull();
    expect(section('Operations')).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Days shown' })).toBeNull();
  });

  it('asks for the last 7 days by default, and keeps a chosen range in the address', async () => {
    api.getDashboard.mockResolvedValue(sampleDashboard(everyDashboardPart()));
    const user = renderInPanel(<FullDashboard />, { permissions: EVERY_PART });
    const days = await screen.findByRole('combobox', { name: 'Days shown' });
    expect(api.getDashboard).toHaveBeenLastCalledWith(
      { from: '2026-12-11', to: '2026-12-17' },
      expect.anything(),
    );
    expect(
      within(days)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Last 7 days', 'Last 28 days', 'Last 90 days']);

    await user.selectOptions(days, '28');
    expect(memoryRouter.current()).toBe('/?days=28');
    await waitFor(() => {
      expect(api.getDashboard).toHaveBeenLastCalledWith(
        { from: '2026-11-20', to: '2026-12-17' },
        expect.anything(),
      );
    });
    const chosen = screen.getByRole('combobox', { name: 'Days shown' });
    expect(chosen instanceof HTMLSelectElement && chosen.value).toBe('28');
  });

  it('opens on the range the address names', async () => {
    memoryRouter.reset('/?days=90');
    api.getDashboard.mockResolvedValue(sampleDashboard(everyDashboardPart()));
    renderInPanel(<FullDashboard />, { permissions: EVERY_PART });
    await screen.findByRole('region', { name: 'Game activity' });
    expect(api.getDashboard).toHaveBeenCalledWith(
      { from: '2026-09-19', to: '2026-12-17' },
      expect.anything(),
    );
  });

  it('shows the activity, each day and the popular games, linked to analytics and the game', async () => {
    api.getDashboard.mockResolvedValue(sampleDashboard(everyDashboardPart()));
    renderInPanel(<FullDashboard />, { permissions: EVERY_PART });
    const activity = await screen.findByRole('region', { name: 'Game activity' });
    expect(
      within(activity)
        .getAllByRole('definition')
        .map((value) => value.textContent),
    ).toEqual(['30', '18', '70']);
    expect(textOf(activity)).toContain('From 11 Dec 2026 to 17 Dec 2026');
    const rows = within(activity).getAllByRole('row');
    // The header and one row per day.
    expect(rows).toHaveLength(8);
    expect(textOf(rows[1])).toBe('11 Dec840');
    expect(
      within(activity).getByRole('link', { name: 'Open analytics' }).getAttribute('href'),
    ).toBe('/analytics');
    const popular = card('Popular games');
    const game = within(popular).getByRole('link', { name: /Car Racing/ });
    expect(game.getAttribute('href')).toBe(`/games/${POPULAR_GAME_ID}`);
    expect(textOf(game)).toContain('20 launches');
  });

  it('says so when nothing happened in the range', async () => {
    api.getDashboard.mockResolvedValue(
      sampleDashboard({
        ...everyDashboardPart(),
        activity: sampleActivity({
          launchAttempts: 0,
          successfulLoads: 0,
          estimatedVisitors: 0,
          days: [{ date: '2026-12-17', launchAttempts: 0, estimatedVisitors: 0 }],
          popularGames: [],
        }),
      }),
    );
    renderInPanel(<FullDashboard />, { permissions: EVERY_PART });
    const activity = await screen.findByRole('region', { name: 'Game activity' });
    expect(textOf(activity)).toContain('No game activity in these days yet.');
    expect(within(activity).queryByRole('table')).toBeNull();
    expect(textOf(card('Popular games'))).toContain('No game was launched in these days.');
  });

  it('lists popular games without links for an admin who may not open games', async () => {
    api.getDashboard.mockResolvedValue(
      sampleDashboard({ recentBuilds: null, activity: sampleActivity() }),
    );
    renderInPanel(<FullDashboard />, { permissions: ['dashboard.view', 'analytics.view'] });
    const popular = await screen.findByRole('region', { name: 'Popular games' });
    expect(textOf(popular)).toContain('Car Racing');
    expect(within(popular).queryByRole('link', { name: /Car Racing/ })).toBeNull();
    // No ads card and no operations without their permissions.
    expect(section('Ad performance')).toBeNull();
    expect(section('Operations')).toBeNull();
  });

  it('shows the ads as waiting for provider approval, with no number', async () => {
    api.getDashboard.mockResolvedValue(sampleDashboard(everyDashboardPart()));
    renderInPanel(<FullDashboard />, { permissions: EVERY_PART });
    const ads = await screen.findByRole('region', { name: 'Ad performance' });
    expect(textOf(ads)).toContain('Waiting for provider approval.');
    expect(textOf(ads)).toContain(WAITING_FOR_PROVIDER_TEXT);
    expect(within(ads).queryByRole('definition')).toBeNull();
    expect(textOf(ads)).not.toMatch(/\d/);
    expect(within(ads).getByRole('link', { name: 'Open ad reports' }).getAttribute('href')).toBe(
      '/ads/reports',
    );
  });

  it('shows the providers’ own numbers once they report', async () => {
    api.getDashboard.mockResolvedValue(
      sampleDashboard({
        ...everyDashboardPart(),
        ads: {
          status: 'READY',
          providers: ['adsense_display'],
          currency: 'USD',
          totals: {
            adRequests: 100,
            impressions: 80,
            clicks: 4,
            estimatedEarningsMicros: 400_000,
            fillRate: 0.8,
            clickThroughRate: 0.05,
            cpmMicros: 5_000_000,
            rpmMicros: 4_000_000,
          },
        },
      }),
    );
    renderInPanel(<FullDashboard />, { permissions: EVERY_PART });
    const ads = await screen.findByRole('region', { name: 'Ad performance' });
    expect(
      within(ads)
        .getAllByRole('definition')
        .map((value) => value.textContent),
    ).toEqual(['80', '4', 'US$0.40']);
    expect(textOf(ads)).not.toContain('Waiting for provider approval');
  });

  it('shows pending submissions, queues, storage and recent activity, each linked to its screen', async () => {
    api.getDashboard.mockResolvedValue(sampleDashboard(everyDashboardPart()));
    renderInPanel(<FullDashboard />, { permissions: EVERY_PART });
    const pending = await screen.findByRole('region', { name: 'Pending submissions' });
    expect(textOf(pending)).toContain('2Waiting for a review.');
    expect(
      within(pending)
        .getByRole('link', { name: 'Open the submissions queue' })
        .getAttribute('href'),
    ).toBe('/submissions');

    const queues = card('Job queues');
    const email = within(queues).getByRole('row', { name: /^Email/ });
    expect(
      within(email)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['3', '0', '0']);
    expect(textOf(within(queues).getByRole('row', { name: /^Maintenance/ }))).toContain('Paused');
    const paused = within(within(queues).getByRole('row', { name: /^Maintenance/ })).getByText(
      'Paused',
    );
    expect(paused.getAttribute('data-tone')).toBe('warning');
    expect(within(queues).getByRole('link', { name: 'Open jobs' }).getAttribute('href')).toBe(
      '/system/jobs',
    );

    const storage = card('Storage');
    expect(textOf(storage)).toContain('3 MB');
    expect(textOf(storage)).toContain('Game files2 MB');
    expect(within(storage).getByRole('link', { name: 'Open storage' }).getAttribute('href')).toBe(
      '/system/storage',
    );

    const recent = card('Recent activity');
    const entry = within(recent).getByRole('link', { name: /Saved the games settings/ });
    expect(entry.getAttribute('href')).toBe(`/system/audit-log?open=${AUDIT_ENTRY_ID}`);
    expect(textOf(entry)).toContain('Asha Admin');
    expect(
      within(recent).getByRole('link', { name: 'Open the audit log' }).getAttribute('href'),
    ).toBe('/system/audit-log');
  });

  it('gives each operations card its empty words', async () => {
    api.getDashboard.mockResolvedValue(
      sampleDashboard({
        ...everyDashboardPart(),
        pendingSubmissions: 0,
        storage: { status: 'NEVER_MEASURED' },
        recentActivity: [],
      }),
    );
    renderInPanel(<FullDashboard />, { permissions: EVERY_PART });
    const pending = await screen.findByRole('region', { name: 'Pending submissions' });
    expect(textOf(pending)).toContain('Nothing to review. All done.');
    expect(textOf(card('Storage'))).toContain('Not measured yet.');
    expect(textOf(card('Recent activity'))).toContain('Nothing has been recorded yet.');
  });

  it('hides recent activity from an admin who may not read the audit log', async () => {
    api.getDashboard.mockResolvedValue(
      sampleDashboard({ ...everyDashboardPart(), recentActivity: null }),
    );
    renderInPanel(<FullDashboard />, {
      permissions: EVERY_PART.filter((permission) => permission !== 'audit-logs.view'),
    });
    await screen.findByRole('region', { name: 'Job queues' });
    expect(section('Recent activity')).toBeNull();
  });

  it('says in its card when a part could not be read, and Try again reads the dashboard again', async () => {
    api.getDashboard.mockResolvedValueOnce(
      sampleDashboard({ ...everyDashboardPart(), queues: null, unavailable: ['queues'] }),
    );
    api.getDashboard.mockResolvedValueOnce(sampleDashboard(everyDashboardPart()));
    const user = renderInPanel(<FullDashboard />, { permissions: EVERY_PART });
    const queues = await screen.findByRole('region', { name: 'Job queues' });
    expect(textOf(queues)).toContain('We could not read the job queues just now.');
    // The rest of the dashboard is there.
    expect(card('Storage')).toBeDefined();
    expect(card('Game activity')).toBeDefined();
    await user.click(within(queues).getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(within(card('Job queues')).queryByRole('row', { name: /^Email/ })).not.toBeNull();
    });
    expect(api.getDashboard).toHaveBeenCalledTimes(2);
  });
});
