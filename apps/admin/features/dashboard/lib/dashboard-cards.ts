import { GAME_STATUSES, type AdminDashboard, type GameStatus } from '@zappyo/validation';

import { STATUS_LOOKS } from '@/components/status-badge';
import { routes } from '@/lib/routes';

/** One line of the "Games by status" card: the status, its number and the games list filtered by it. */
export type GameStatusLine = {
  status: GameStatus;
  label: string;
  count: number;
  href: string;
};

/** The games list filtered by one status, as its Status filter writes the address. */
export function gamesWithStatusHref(status: GameStatus): string {
  return `${routes.games()}?${new URLSearchParams({ status }).toString()}`;
}

/** Every game status in the workflow's order (a status no game has shows 0), each linked to its list. */
export function gameStatusLines(gamesByStatus: AdminDashboard['gamesByStatus']): GameStatusLine[] {
  return GAME_STATUSES.map((status) => ({
    status,
    label: STATUS_LOOKS.game[status].label,
    count: gamesByStatus[status] ?? 0,
    href: gamesWithStatusHref(status),
  }));
}

/** How many games there are outside the bin. */
export function totalGames(gamesByStatus: AdminDashboard['gamesByStatus']): number {
  return GAME_STATUSES.reduce((sum, status) => sum + (gamesByStatus[status] ?? 0), 0);
}

/** True when there is nothing to count yet: no game and no build. */
export function isEmptyDashboard(dashboard: AdminDashboard): boolean {
  return (
    totalGames(dashboard.gamesByStatus) === 0 &&
    dashboard.buildsInProgress === 0 &&
    dashboard.buildsFailed === 0
  );
}
