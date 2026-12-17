import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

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

const GAME_ID = DASHBOARD_GAME_ID;
const BUILD_ID = DASHBOARD_BUILD_ID;

function card(name: string): HTMLElement {
  return screen.getByRole('region', { name });
}

afterEach(() => {
  cleanup();
});

describe('DashboardNumbers', () => {
  it('shows the games by status, each linked to the games list filtered by it', async () => {
    renderInPanel(<DashboardNumbers dashboard={sampleDashboard()} />, {
      permissions: ['dashboard.view', 'games.view'],
    });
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
    renderInPanel(<DashboardNumbers dashboard={sampleDashboard()} />, {
      permissions: ['dashboard.view', 'games.view'],
    });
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
    renderInPanel(<DashboardNumbers dashboard={sampleDashboard()} />, {
      permissions: ['dashboard.view', 'games.view'],
    });
    const recent = await screen.findByRole('region', { name: 'Latest builds' });
    const link = within(recent).getByRole('link');
    expect(link.getAttribute('href')).toBe(`/games/${GAME_ID}/builds/${BUILD_ID}`);
    expect(textOf(link)).toContain('Car Racing');
    expect(textOf(link)).toContain('Version 2');
    expect(textOf(link)).toContain('Ready');
  });

  it('says so when there is a game but no build yet', async () => {
    renderInPanel(
      <DashboardNumbers
        dashboard={sampleDashboard({
          gamesByStatus: gameCounts({ DRAFT: 1 }),
          buildsInProgress: 0,
          buildsFailed: 0,
          recentBuilds: [],
        })}
      />,
      { permissions: ['dashboard.view', 'games.view'] },
    );
    const recent = await screen.findByRole('region', { name: 'Latest builds' });
    expect(textOf(recent)).toContain('No builds yet.');
    expect(textOf(card('Games by status'))).toContain('1 game outside the bin.');
  });

  it('hides the newest builds from an admin who may not see games', async () => {
    renderInPanel(<DashboardNumbers dashboard={sampleDashboard({ recentBuilds: null })} />, {
      permissions: ['dashboard.view'],
    });
    await screen.findByRole('region', { name: 'Games by status' });
    expect(screen.queryByRole('region', { name: 'Latest builds' })).toBeNull();
    expect(card('Builds')).toBeDefined();
  });

  it('shows an empty state with New game when there is nothing to count', async () => {
    renderInPanel(<DashboardNumbers dashboard={emptyDashboard()} />, {
      permissions: ['dashboard.view', 'games.view', 'games.create'],
    });
    expect(await screen.findByRole('heading', { name: 'No games yet' })).toBeDefined();
    expect(screen.getByRole('link', { name: 'New game' }).getAttribute('href')).toBe('/games/new');
    expect(screen.queryByRole('region', { name: 'Games by status' })).toBeNull();
  });

  it('offers no New game without games.create', async () => {
    renderInPanel(<DashboardNumbers dashboard={emptyDashboard(null)} />, {
      permissions: ['dashboard.view'],
    });
    expect(await screen.findByRole('heading', { name: 'No games yet' })).toBeDefined();
    expect(screen.queryByRole('link', { name: 'New game' })).toBeNull();
  });
});
