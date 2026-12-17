import { describe, expect, it } from 'vitest';

import { sampleGame } from '@/test/game-samples';

import { GAME_BULK_ACTIONS, bulkOutcome, outcomeText } from './bulk-actions';

function spec(action: string) {
  const found = GAME_BULK_ACTIONS.find((item) => item.action === action);
  if (found === undefined) {
    throw new Error(`No ${action}.`);
  }
  return found;
}

describe('the bulk actions', () => {
  it('are gated by the permission of their one-game route', () => {
    expect(
      GAME_BULK_ACTIONS.map((item) => [item.action, item.permission, item.destructive]),
    ).toEqual([
      ['PUBLISH', 'games.publish', false],
      ['UNPUBLISH', 'games.publish', false],
      ['ARCHIVE', 'games.publish', true],
      ['DELETE', 'games.delete', true],
    ]);
  });

  it('ask with the number of games, in the danger tone for archive and delete', () => {
    expect(spec('PUBLISH').confirm(1)).toMatchObject({ title: 'Publish 1 game?', tone: 'default' });
    expect(spec('UNPUBLISH').confirm(2)).toMatchObject({ title: 'Hide 2 games?', tone: 'default' });
    expect(spec('ARCHIVE').confirm(3)).toMatchObject({ title: 'Archive 3 games?', tone: 'danger' });
    expect(spec('DELETE').confirm(4)).toMatchObject({
      title: 'Delete 4 games?',
      confirmLabel: 'Delete 4 games',
      tone: 'danger',
    });
  });

  it('name the action and the games on the confirm button, never a bare verb (P8-AD-08)', () => {
    expect(GAME_BULK_ACTIONS.map((action) => action.confirm(1).confirmLabel)).toEqual([
      'Publish 1 game',
      'Hide 1 game',
      'Archive 1 game',
      'Delete 1 game',
    ]);
    expect(spec('UNPUBLISH').confirm(3).confirmLabel).toBe('Hide 3 games');
  });

  it('count what was done and name each refused game by its title', () => {
    const games = [sampleGame({ id: 'a', title: 'Alpha' }), sampleGame({ id: 'b', title: 'Beta' })];
    const outcome = bulkOutcome(spec('ARCHIVE'), games, [
      { gameId: 'a', isSuccess: true, error: null },
      {
        gameId: 'b',
        isSuccess: false,
        error: { code: 'INVALID_STATE_TRANSITION', message: 'Already archived.' },
      },
      { gameId: 'c', isSuccess: false, error: { code: 'NOT_FOUND', message: 'Gone.' } },
    ]);
    expect(outcome).toMatchObject({ total: 3, succeeded: 1 });
    expect(outcome.failures).toEqual([
      { gameId: 'b', title: 'Beta', reason: 'Already archived.' },
      // A game no longer on the page is named by its id.
      { gameId: 'c', title: 'c', reason: 'Gone.' },
    ]);
    expect(outcomeText(outcome)).toBe('1 of 3 games archived');
    expect(
      outcomeText(
        bulkOutcome(spec('DELETE'), games, [{ gameId: 'a', isSuccess: true, error: null }]),
      ),
    ).toBe('1 game moved to the bin');
  });
});
