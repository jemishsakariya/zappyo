import { screen, waitFor, within } from '@testing-library/react';
import type {
  AnalyticsGameQuery,
  AnalyticsGamesQuery,
  AnalyticsReportQuery,
  AnalyticsSearchQueriesQuery,
} from '@zappyo/validation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/services/api-error';
import { pageOf, renderInPanel } from '@/test/admin-users-samples';
import {
  CATEGORY_ID,
  GAME_ID,
  sampleCategories,
  sampleDevices,
  sampleGameReport,
  sampleGameRow,
  sampleOverview,
  sampleSearchQueries,
  sampleTrafficSources,
} from '@/test/analytics-samples';
import { attributeOf, textOf } from '@/test/dom-text';
import { memoryRouter } from '@/test/memory-router';

import { AnalyticsCategoriesScreen, AnalyticsSearchScreen } from './analytics-breakdown-screens';
import { AnalyticsErrorsScreen, AnalyticsGamesScreen } from './analytics-games-screen';
import { AnalyticsOverviewScreen } from './analytics-overview-screen';
import { GameAnalyticsTab } from './game-analytics-tab';

const api = vi.hoisted(() => ({
  getAnalyticsOverview: vi.fn<(query: AnalyticsReportQuery) => Promise<unknown>>(),
  listAnalyticsGames: vi.fn<(query: AnalyticsGamesQuery) => Promise<unknown>>(),
  getAnalyticsGame: vi.fn<(gameId: string, query: AnalyticsGameQuery) => Promise<unknown>>(),
  getAnalyticsCategories: vi.fn<(query: AnalyticsReportQuery) => Promise<unknown>>(),
  getAnalyticsSearchQueries: vi.fn<(query: AnalyticsSearchQueriesQuery) => Promise<unknown>>(),
  getAnalyticsDevices: vi.fn<(query: AnalyticsReportQuery) => Promise<unknown>>(),
  getAnalyticsTrafficSources: vi.fn<(query: AnalyticsReportQuery) => Promise<unknown>>(),
}));
vi.mock('../api/analytics.api', () => api);
vi.mock('next/navigation', () => import('@/test/memory-router'));

const catalogue = vi.hoisted(() => ({ readCategoryTree: vi.fn() }));
vi.mock('@/components/pickers/catalogue', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  readCategoryTree: catalogue.readCategoryTree,
}));

const RANGE = { from: '2026-11-17', to: '2026-12-16' };
const VIEWER = ['analytics.view', 'games.view'] as const;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-16T12:00:00.000Z'));
  memoryRouter.reset('/analytics');
  api.getAnalyticsOverview.mockReset().mockResolvedValue(sampleOverview());
  api.listAnalyticsGames.mockReset().mockResolvedValue(pageOf([sampleGameRow()]));
  api.getAnalyticsGame.mockReset().mockResolvedValue(sampleGameReport());
  api.getAnalyticsCategories.mockReset().mockResolvedValue(sampleCategories());
  api.getAnalyticsSearchQueries.mockReset().mockResolvedValue(sampleSearchQueries());
  api.getAnalyticsDevices.mockReset().mockResolvedValue(sampleDevices());
  api.getAnalyticsTrafficSources.mockReset().mockResolvedValue(sampleTrafficSources());
  catalogue.readCategoryTree.mockReset().mockResolvedValue([
    {
      id: CATEGORY_ID,
      name: 'Racing',
      parentId: null,
    },
  ]);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('the analytics overview', () => {
  it('shows a loading state first, then each total with its definition', async () => {
    renderInPanel(<AnalyticsOverviewScreen />, { permissions: [...VIEWER] });
    expect(screen.getAllByRole('status').map(textOf)).toContain('Loading the totals');
    const totals = await screen.findByRole('region', { name: 'Totals' });
    expect(within(totals).getByText('Visitors (estimated)')).toBeDefined();
    expect(within(totals).getByText('900')).toBeDefined();
    expect(within(totals).getByText('12 (3.5%)')).toBeDefined();
    expect(within(totals).getByText('2.4 s')).toBeDefined();
    expect(within(totals).getByText(/Times someone pressed Play/)).toBeDefined();
    expect(within(totals).getByText(/Game pages where the player appeared/)).toBeDefined();
    expect(within(totals).getByText(/Real gameplay, unlike a player load/)).toBeDefined();
    expect(api.getAnalyticsOverview).toHaveBeenCalledWith(RANGE, expect.anything());
    // The previous 30 days, for the change line.
    expect(api.getAnalyticsOverview).toHaveBeenCalledWith(
      { from: '2026-10-18', to: '2026-11-16' },
      expect.anything(),
    );
    expect(
      await screen.findByRole('table', { name: 'Top games by launch attempts' }),
    ).toBeDefined();
  });

  it('sends every filter to every report, and keeps them in the address', async () => {
    memoryRouter.reset(`/analytics?device=MOBILE&categoryId=${CATEGORY_ID}`);
    const user = renderInPanel(<AnalyticsOverviewScreen />, { permissions: [...VIEWER] });
    await screen.findByRole('region', { name: 'Totals' });
    const filtered = { ...RANGE, device: 'MOBILE', categoryId: CATEGORY_ID };
    for (const call of [
      api.getAnalyticsOverview,
      api.getAnalyticsDevices,
      api.getAnalyticsTrafficSources,
      api.getAnalyticsCategories,
    ]) {
      expect(call).toHaveBeenCalledWith(filtered, expect.anything());
    }
    expect(api.listAnalyticsGames).toHaveBeenCalledWith(
      { ...filtered, page: 1, pageSize: 5, sort: '-launchAttempts' },
      expect.anything(),
    );

    await user.selectOptions(screen.getByRole('combobox', { name: 'Traffic source' }), 'SOCIAL');
    expect(memoryRouter.current()).toContain('trafficSource=SOCIAL');
    await waitFor(() => {
      expect(api.getAnalyticsDevices).toHaveBeenLastCalledWith(
        { ...filtered, trafficSource: 'SOCIAL' },
        expect.anything(),
      );
    });
    expect(api.getAnalyticsOverview).toHaveBeenCalledWith(
      { ...filtered, trafficSource: 'SOCIAL' },
      expect.anything(),
    );

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(memoryRouter.current()).toBe('/analytics');
  });

  it('says there is no data for a period without events', async () => {
    api.getAnalyticsOverview.mockResolvedValue(sampleOverview(false));
    renderInPanel(<AnalyticsOverviewScreen />, { permissions: [...VIEWER] });
    const loads = await screen.findByRole('region', { name: 'Game loads by day' });
    expect(await within(loads).findByText('No data for this period')).toBeDefined();
    const visits = screen.getByRole('region', { name: 'Visits by day' });
    expect(within(visits).getByText('No data for this period')).toBeDefined();
  });

  it('shows an error with Try again when a report fails, and keeps the rest', async () => {
    api.getAnalyticsDevices.mockRejectedValue(
      new ApiError({ code: 'INTERNAL_ERROR', message: 'x', status: 500, requestId: 'req-9' }),
    );
    renderInPanel(<AnalyticsOverviewScreen />, { permissions: [...VIEWER] });
    const devices = await screen.findByRole('region', { name: 'Devices' });
    expect(await within(devices).findByText('We could not load the devices')).toBeDefined();
    expect(within(devices).getByRole('button', { name: 'Try again' })).toBeDefined();
    expect(screen.getByRole('region', { name: 'Totals' })).toBeDefined();
  });
});

describe('the games and errors reports', () => {
  it('shows rates as percentages with the counts in a tooltip, and sorts on the server', async () => {
    memoryRouter.reset('/analytics/games');
    const user = renderInPanel(<AnalyticsGamesScreen />, { permissions: [...VIEWER] });
    const table = await screen.findByRole('table', { name: 'Games' });
    const rate = within(table).getByTitle('12 of 340 launch attempts failed');
    expect(textOf(rate)).toBe('3.5% (12 of 340 launch attempts failed)');
    expect(attributeOf(within(table).getByRole('link', { name: 'Car Racing' }), 'href')).toBe(
      `/games/${GAME_ID}/analytics`,
    );
    expect(api.listAnalyticsGames).toHaveBeenCalledWith(
      { ...RANGE, page: 1, pageSize: 24, sort: '-launchAttempts' },
      expect.anything(),
    );
    await user.click(within(table).getByRole('button', { name: /Sessions/ }));
    expect(memoryRouter.current()).toContain('sort=-sessions');
  });

  it('says so when no game had activity', async () => {
    api.listAnalyticsGames.mockResolvedValue(pageOf([]));
    renderInPanel(<AnalyticsGamesScreen />, { permissions: ['analytics.view'] });
    expect(await screen.findByText('No game activity in this period')).toBeDefined();
  });

  it('lists the worst failure rate first, with the reasons', async () => {
    renderInPanel(<AnalyticsErrorsScreen />, { permissions: ['analytics.view'] });
    const table = await screen.findByRole('table', { name: 'Games by load errors' });
    expect(within(table).getByText('Took too long 9 · Game error 3')).toBeDefined();
    // Without games.view the game is not a link to the editor.
    expect(within(table).queryByRole('link', { name: 'Car Racing' })).toBeNull();
    expect(api.listAnalyticsGames).toHaveBeenCalledWith(
      { ...RANGE, page: 1, pageSize: 24, sort: '-failureRate' },
      expect.anything(),
    );
  });
});

describe('the breakdown reports', () => {
  it('shows the categories with their page views', async () => {
    renderInPanel(<AnalyticsCategoriesScreen />, { permissions: [...VIEWER] });
    const table = await screen.findByRole('table', { name: 'Categories' });
    expect(within(table).getByText('Racing (75 page views)')).toBeDefined();
  });

  it('shows search terms as plain text, with only the dates as filters', async () => {
    renderInPanel(<AnalyticsSearchScreen />, { permissions: [...VIEWER] });
    const zero = await screen.findByRole('table', { name: 'Searches that found nothing' });
    expect(within(zero).getByText('<b>moto</b>')).toBeDefined();
    expect(api.getAnalyticsSearchQueries).toHaveBeenCalledWith(
      { ...RANGE, limit: 50 },
      expect.anything(),
    );
    expect(screen.queryByRole('combobox', { name: 'Device' })).toBeNull();
  });

  it('shows the error of a report that failed', async () => {
    api.getAnalyticsSearchQueries.mockRejectedValue(new Error('down'));
    renderInPanel(<AnalyticsSearchScreen />, { permissions: [...VIEWER] });
    expect(await screen.findByText('We could not load the search report')).toBeDefined();
  });
});

describe('the game’s Analytics tab', () => {
  it('shows the game’s numbers and links to the report filtered to it', async () => {
    memoryRouter.reset(`/games/${GAME_ID}/analytics`);
    renderInPanel(<GameAnalyticsTab gameId={GAME_ID} />, { permissions: [...VIEWER] });
    expect(await screen.findByText('328 (96.5%)')).toBeDefined();
    expect(screen.getByText(/328 of 340 launch attempts loaded/)).toBeDefined();
    expect(api.getAnalyticsGame).toHaveBeenCalledWith(GAME_ID, RANGE, expect.anything());
    expect(
      attributeOf(screen.getByRole('link', { name: 'Open the full report for this game' }), 'href'),
    ).toBe(`/analytics?gameId=${GAME_ID}&from=2026-11-17&to=2026-12-16`);
  });
});
