import type { AdminGameListItem, BulkGameResult, PermissionKey } from '@zappyo/validation';

import type { ConfirmSpec } from '@/components/data-table';

import { bulkFailureText, gamesText } from './game-labels';

/** The bulk actions of the game table (P2-AD-09); setting the category comes with its own picker later. */
export type GameBulkAction = 'PUBLISH' | 'UNPUBLISH' | 'ARCHIVE' | 'DELETE';

export type GameBulkActionSpec = {
  action: GameBulkAction;
  label: string;
  /** The permission of the action's one-game route, which the API checks for each game. */
  permission: PermissionKey;
  /** "published": "3 games published". */
  done: string;
  destructive: boolean;
  confirm: (count: number) => ConfirmSpec;
};

export const GAME_BULK_ACTIONS: readonly GameBulkActionSpec[] = [
  {
    action: 'PUBLISH',
    label: 'Publish',
    permission: 'games.publish',
    done: 'published',
    destructive: false,
    confirm: (count) => ({
      title: `Publish ${gamesText(count)}?`,
      description:
        'Each game goes live on the website now. A game that is not ready stays as it is, and the result says what it is missing.',
      confirmLabel: 'Publish',
      tone: 'default',
    }),
  },
  {
    action: 'UNPUBLISH',
    label: 'Hide',
    permission: 'games.publish',
    done: 'hidden',
    destructive: false,
    confirm: (count) => ({
      title: `Hide ${gamesText(count)}?`,
      description: 'They leave the website at once. You can publish them again later.',
      confirmLabel: 'Hide',
      tone: 'default',
    }),
  },
  {
    action: 'ARCHIVE',
    label: 'Archive',
    permission: 'games.publish',
    done: 'archived',
    destructive: true,
    confirm: (count) => ({
      title: `Archive ${gamesText(count)}?`,
      description: 'They leave the website and the active lists. You can publish them again later.',
      confirmLabel: 'Archive',
      tone: 'danger',
    }),
  },
  {
    action: 'DELETE',
    label: 'Delete',
    permission: 'games.delete',
    done: 'moved to the bin',
    destructive: true,
    confirm: (count) => ({
      title: `Delete ${gamesText(count)}?`,
      description:
        'They leave the website and go to the bin, where they can be restored for a while.',
      confirmLabel: 'Delete',
      tone: 'danger',
    }),
  },
];

/** One game a bulk action refused, and why. */
export type BulkFailure = { gameId: string; title: string; reason: string };

export type BulkOutcome = {
  spec: GameBulkActionSpec;
  /** How many games the action was run on. */
  total: number;
  succeeded: number;
  failures: BulkFailure[];
};

/** Counts the games done and names each refused one, with its reason. */
export function bulkOutcome(
  spec: GameBulkActionSpec,
  games: readonly AdminGameListItem[],
  results: readonly BulkGameResult[],
): BulkOutcome {
  const titles = new Map(games.map((game) => [game.id, game.title]));
  const failures = results
    .filter((result) => !result.isSuccess)
    .map((result) => ({
      gameId: result.gameId,
      title: titles.get(result.gameId) ?? result.gameId,
      reason: bulkFailureText(result),
    }));
  return {
    spec,
    total: results.length,
    succeeded: results.length - failures.length,
    failures,
  };
}

/** "3 games published", "2 of 3 games published". */
export function outcomeText({ spec, total, succeeded }: BulkOutcome): string {
  return succeeded === total
    ? `${gamesText(total)} ${spec.done}`
    : `${succeeded} of ${gamesText(total)} ${spec.done}`;
}
