import { isValidElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import {
  AnalyticsCategoriesScreen,
  AnalyticsDevicesScreen,
  AnalyticsErrorsScreen,
  AnalyticsGamesScreen,
  AnalyticsOverviewScreen,
  AnalyticsSearchScreen,
  AnalyticsTrafficSourcesScreen,
  GameAnalyticsTab,
} from '@/features/analytics';

import GameAnalyticsPage from '../games/[gameId]/analytics/page';
import CategoriesPage from './categories/page';
import DevicesPage from './devices/page';
import ErrorsPage from './errors/page';
import GamesPage from './games/page';
import OverviewPage from './page';
import SearchPage from './search/page';
import TrafficSourcesPage from './traffic-sources/page';

const permissions = vi.hoisted(() => ({
  requirePermission: vi.fn<(rule: unknown) => Promise<void>>(),
}));
vi.mock('@/lib/permissions.server', () => permissions);

const PAGES = [
  ['/analytics', OverviewPage, AnalyticsOverviewScreen],
  ['/analytics/games', GamesPage, AnalyticsGamesScreen],
  ['/analytics/errors', ErrorsPage, AnalyticsErrorsScreen],
  ['/analytics/categories', CategoriesPage, AnalyticsCategoriesScreen],
  ['/analytics/search', SearchPage, AnalyticsSearchScreen],
  ['/analytics/devices', DevicesPage, AnalyticsDevicesScreen],
  ['/analytics/traffic-sources', TrafficSourcesPage, AnalyticsTrafficSourcesScreen],
] as const;

describe('the analytics pages (P7-AD-03 to P7-AD-05)', () => {
  it.each(PAGES)(
    '%s is gated by analytics.view, then draws its screen',
    async (_path, Page, Screen) => {
      permissions.requirePermission.mockReset().mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
      await expect(Page()).rejects.toThrow('NEXT_REDIRECT');
      expect(permissions.requirePermission).toHaveBeenCalledWith('analytics.view');

      permissions.requirePermission.mockReset().mockResolvedValueOnce(undefined);
      const page = await Page();
      expect(isValidElement(page) && page.type === Screen).toBe(true);
    },
  );

  it('opens the game’s Analytics tab only with games.view and analytics.view', async () => {
    const params = Promise.resolve({ gameId: 'game-1' });
    permissions.requirePermission.mockReset().mockRejectedValueOnce(new Error('NEXT_REDIRECT'));
    await expect(GameAnalyticsPage({ params })).rejects.toThrow('NEXT_REDIRECT');
    expect(permissions.requirePermission).toHaveBeenCalledWith({
      allOf: ['games.view', 'analytics.view'],
    });

    permissions.requirePermission.mockReset().mockResolvedValueOnce(undefined);
    const page = await GameAnalyticsPage({ params });
    expect(page.type).toBe(GameAnalyticsTab);
    expect(page.props).toEqual({ gameId: 'game-1' });
  });
});
