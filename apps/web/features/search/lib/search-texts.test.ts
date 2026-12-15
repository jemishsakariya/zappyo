import { describe, expect, it } from 'vitest';

import { searchResultsCount } from './search-texts';

describe('searchResultsCount', () => {
  it('counts the games found', () => {
    expect(searchResultsCount(0)).toBe('No games found.');
    expect(searchResultsCount(1)).toBe('1 game found.');
    expect(searchResultsCount(1234)).toBe('1,234 games found.');
  });
});
