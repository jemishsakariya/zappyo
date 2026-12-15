import { describe, expect, it } from 'vitest';

import { savedMessageFor } from './public-site';

describe('the toast of a save', () => {
  it('says the website follows only for an item the website shows', () => {
    expect(savedMessageFor('Game saved', true)).toBe(
      'Game saved. The website updates within a few seconds.',
    );
    expect(savedMessageFor('Game saved', false)).toBe('Game saved');
  });
});
