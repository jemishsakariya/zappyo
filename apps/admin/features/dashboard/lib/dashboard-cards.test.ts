import { GAME_STATUSES, ListGamesQuerySchema } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { parseTableQuery } from '@/lib/url-table-state';
import { emptyDashboard, gameCounts } from '@/test/dashboard-samples';

import {
  gameStatusLines,
  gamesWithStatusHref,
  isEmptyDashboard,
  totalGames,
} from './dashboard-cards';

describe('the dashboard cards', () => {
  it('lists every status in the workflow order with its label, number and filtered list', () => {
    const lines = gameStatusLines(gameCounts({ PUBLISHED: 4, DRAFT: 2 }));
    expect(lines.map((line) => line.status)).toEqual([...GAME_STATUSES]);
    expect(lines[0]).toEqual({
      status: 'DRAFT',
      label: 'Draft',
      count: 2,
      href: '/games?status=DRAFT',
    });
    expect(lines.find((line) => line.status === 'PUBLISHED')?.count).toBe(4);
    expect(lines.find((line) => line.status === 'HIDDEN')?.count).toBe(0);
  });

  it('links to the address the games list reads as that status filter', () => {
    for (const status of GAME_STATUSES) {
      const query = gamesWithStatusHref(status).split('?')[1] ?? '';
      expect(parseTableQuery(ListGamesQuerySchema, new URLSearchParams(query)).status).toBe(status);
    }
  });

  it('adds up the games and knows when there is nothing to count', () => {
    expect(totalGames(gameCounts({ DRAFT: 2, ARCHIVED: 3 }))).toBe(5);
    const empty = emptyDashboard();
    expect(isEmptyDashboard(empty)).toBe(true);
    expect(isEmptyDashboard({ ...empty, gamesByStatus: gameCounts({ DRAFT: 1 }) })).toBe(false);
    expect(isEmptyDashboard({ ...empty, buildsFailed: 1 })).toBe(false);
    expect(isEmptyDashboard({ ...empty, buildsInProgress: 1 })).toBe(false);
  });
});
