import { describe, expect, it } from 'vitest';

import {
  bulkFailureText,
  failedChecksText,
  failingCheckText,
  gamesText,
  playsText,
} from './game-labels';

describe('the game labels', () => {
  it('count plays and games in words, with thousands grouped', () => {
    expect(playsText(0)).toBe('0 plays');
    expect(playsText(1)).toBe('1 play');
    expect(playsText(12_045)).toBe('12,045 plays');
    expect(gamesText(1)).toBe('1 game');
    expect(gamesText(2)).toBe('2 games');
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

describe('the failing external address texts (P6-AD-10)', () => {
  it('flags a game from the third failed day on', () => {
    expect(failingCheckText(0)).toBeNull();
    expect(failingCheckText(2)).toBeNull();
    expect(failingCheckText(3)).toBe('Address failing 3 days');
    expect(failingCheckText(12)).toBe('Address failing 12 days');
  });

  it('counts the failed daily checks in a row', () => {
    expect(failedChecksText(0)).toBeNull();
    expect(failedChecksText(1)).toBe('The daily check has failed once.');
    expect(failedChecksText(4)).toBe('The daily check has failed 4 days in a row.');
  });
});
