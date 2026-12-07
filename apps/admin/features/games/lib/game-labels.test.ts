import { describe, expect, it } from 'vitest';

import { sampleCategory } from '@/test/category-samples';

import { bulkFailureText, categoryFilterOptions, gamesText, playsText } from './game-labels';

describe('the game labels', () => {
  it('count plays and games in words, with thousands grouped', () => {
    expect(playsText(0)).toBe('0 plays');
    expect(playsText(1)).toBe('1 play');
    expect(playsText(12_045)).toBe('12,045 plays');
    expect(gamesText(1)).toBe('1 game');
    expect(gamesText(2)).toBe('2 games');
  });

  it('name each category by its path, in tree order', () => {
    expect(
      categoryFilterOptions([
        sampleCategory({ id: 'action', name: 'Action' }),
        sampleCategory({ id: 'shooter', name: 'Shooter', parentId: 'action', depth: 2 }),
        sampleCategory({ id: 'arena', name: 'Arena', parentId: 'shooter', depth: 3 }),
        sampleCategory({ id: 'puzzle', name: 'Puzzle' }),
      ]),
    ).toEqual([
      { value: 'action', label: 'Action' },
      { value: 'shooter', label: 'Action / Shooter' },
      { value: 'arena', label: 'Action / Shooter / Arena' },
      { value: 'puzzle', label: 'Puzzle' },
    ]);
  });
});

describe('bulkFailureText', () => {
  it('gives the message, and for a game not ready what it is missing', () => {
    expect(bulkFailureText({ gameId: 'a', isSuccess: true, error: null })).toBe('');
    expect(
      bulkFailureText({
        gameId: 'a',
        isSuccess: false,
        error: { code: 'NOT_FOUND', message: 'This game does not exist.' },
      }),
    ).toBe('This game does not exist.');
    expect(
      bulkFailureText({
        gameId: 'a',
        isSuccess: false,
        error: {
          code: 'GAME_NOT_READY',
          message: 'Not ready.',
          details: { isReady: false, missing: ['shortDescription', 'activeBuild'] },
        },
      }),
    ).toBe('Not ready. Missing: short description, active build.');
  });

  it('gives only the message when the missing list is absent, empty or not understood', () => {
    for (const details of [
      undefined,
      null,
      'icon',
      { isReady: false },
      { missing: 'icon' },
      { missing: [] },
      { missing: ['not-a-requirement'] },
    ]) {
      expect(
        bulkFailureText({
          gameId: 'a',
          isSuccess: false,
          error: { code: 'GAME_NOT_READY', message: 'Not ready.', details },
        }),
      ).toBe('Not ready.');
    }
  });
});
