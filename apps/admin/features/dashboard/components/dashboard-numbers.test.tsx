import { cleanup, screen, waitFor, within } from '@testing-library/react';
import type { AdminDashboard } from '@zappyo/validation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/services/api-error';
import { textOf } from '@/test/dom-text';
import { renderInPanel } from '@/test/admin-users-samples';
import {
  DASHBOARD_BUILD_ID,
  DASHBOARD_GAME_ID,
  emptyDashboard,
  gameCounts,
  sampleDashboard,
} from '@/test/dashboard-samples';

import { DashboardNumbers } from './dashboard-numbers';

vi.mock('next/navigation', () => import('@/test/memory-router'));

const api = vi.hoisted(() => ({ getDashboard: vi.fn<() => Promise<AdminDashboard>>() }));
vi.mock('../api/dashboard.api', () => api);

const GAME_ID = DASHBOARD_GAME_ID;
const BUILD_ID = DASHBOARD_BUILD_ID;

function card(name: string): HTMLElement {
  return screen.getByRole('region', { name });
}

beforeEach(() => {
  api.getDashboard.mockReset();
});

afterEach(() => {
  cleanup();
});

describe('DashboardNumbers', () => {
  it('says it is loading while the numbers come', () => {
    api.getDashboard.mockReturnValue(new Promise(() => undefined));
    renderInPanel(<DashboardNumbers />, { permissions: ['dashboard.view', 'games.view'] });
    expect(
      screen
        .getAllByRole('status')
        .some((status) => status.textContent === 'Loading the games and builds'),
    ).toBe(true);
    expect(screen.getByRole('heading', { level: 2, name: 'Games and builds' })).toBeDefined();
  });

  it('shows the games by status, each linked to the games list filtered by it', async () => {
    api.getDashboard.mockResolvedValue(sampleDashboard());
    renderInPanel(<DashboardNumbers />, { permissions: ['dashboard.view', 'games.view'] });
    const games = await screen.findByRole('region', { name: 'Games by status' });
    expect(textOf(games)).toContain('4 games outside the bin.');
    const links = within(games)
      .getAllByRole('link')
      .map((link) => [
        link.firstElementChild?.textContent,
        link.lastElementChild?.textContent,
        link.getAttribute('href'),
      ]);
    expect(links).toEqual([
      ['Draft', '3', '/games?status=DRAFT'],
      ['In review', '0', '/games?status=IN_REVIEW'],
      ['Scheduled', '0', '/games?status=SCHEDULED'],
      ['Published', '1', '/games?status=PUBLISHED'],
      ['Hidden', '0', '/games?status=HIDDEN'],
      ['Archived', '0', '/games?status=ARCHIVED'],
    ]);
  });

  it('shows the builds in progress and failed', async () => {
    api.getDashboard.mockResolvedValue(sampleDashboard());
    renderInPanel(<DashboardNumbers />, { permissions: ['dashboard.view', 'games.view'] });
    const builds = await screen.findByRole('region', { name: 'Builds' });
    const terms = within(builds)
      .getAllByRole('term')
      .map((term) => term.textContent);
    const values = within(builds)
      .getAllByRole('definition')
      .map((value) => value.textContent);
    expect(terms).toEqual(['In progress', 'Failed']);
    expect(values).toEqual(['2', '1']);
  });

  it('lists the newest builds, each linked to its page', async () => {
    api.getDashboard.mockResolvedValue(sampleDashboard());
    renderInPanel(<DashboardNumbers />, { permissions: ['dashboard.view', 'games.view'] });
    const recent = await screen.findByRole('region', { name: 'Latest builds' });
    const link = within(recent).getByRole('link');
    expect(link.getAttribute('href')).toBe(`/games/${GAME_ID}/builds/${BUILD_ID}`);
    expect(textOf(link)).toContain('Car Racing');
    expect(textOf(link)).toContain('Version 2');
    expect(textOf(link)).toContain('Ready');
  });

  it('says so when there is a game but no build yet', async () => {
    api.getDashboard.mockResolvedValue(
      sampleDashboard({
        gamesByStatus: gameCounts({ DRAFT: 1 }),
        buildsInProgress: 0,
        buildsFailed: 0,
        recentBuilds: [],
      }),
    );
    renderInPanel(<DashboardNumbers />, { permissions: ['dashboard.view', 'games.view'] });
    const recent = await screen.findByRole('region', { name: 'Latest builds' });
    expect(textOf(recent)).toContain('No builds yet.');
    expect(textOf(card('Games by status'))).toContain('1 game outside the bin.');
  });

  it('hides the newest builds from an admin who may not see games', async () => {
    api.getDashboard.mockResolvedValue(sampleDashboard({ recentBuilds: null }));
    renderInPanel(<DashboardNumbers />, { permissions: ['dashboard.view'] });
    await screen.findByRole('region', { name: 'Games by status' });
    expect(screen.queryByRole('region', { name: 'Latest builds' })).toBeNull();
    expect(card('Builds')).toBeDefined();
  });

  it('shows an empty state with New game when there is nothing to count', async () => {
    api.getDashboard.mockResolvedValue(emptyDashboard());
    renderInPanel(<DashboardNumbers />, {
      permissions: ['dashboard.view', 'games.view', 'games.create'],
    });
    expect(await screen.findByRole('heading', { name: 'No games yet' })).toBeDefined();
    expect(screen.getByRole('link', { name: 'New game' }).getAttribute('href')).toBe('/games/new');
    expect(screen.queryByRole('region', { name: 'Games by status' })).toBeNull();
  });

  it('offers no New game without games.create', async () => {
    api.getDashboard.mockResolvedValue(emptyDashboard(null));
    renderInPanel(<DashboardNumbers />, { permissions: ['dashboard.view'] });
    expect(await screen.findByRole('heading', { name: 'No games yet' })).toBeDefined();
    expect(screen.queryByRole('link', { name: 'New game' })).toBeNull();
  });

  it('shows the failure with its request id, and Try again loads the numbers', async () => {
    api.getDashboard.mockRejectedValueOnce(
      new ApiError({ status: 500, code: 'INTERNAL_ERROR', message: 'Boom', requestId: 'req-9' }),
    );
    api.getDashboard.mockResolvedValueOnce(sampleDashboard());
    const user = renderInPanel(<DashboardNumbers />, {
      permissions: ['dashboard.view', 'games.view'],
    });
    expect(
      await screen.findByRole('heading', { name: 'We could not load the games and builds' }),
    ).toBeDefined();
    expect(document.body.textContent).toContain('req-9');
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(screen.getByRole('region', { name: 'Games by status' })).toBeDefined();
    });
    expect(api.getDashboard).toHaveBeenCalledTimes(2);
  });
});
