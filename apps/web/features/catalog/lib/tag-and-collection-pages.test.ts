import { describe, expect, it } from 'vitest';

import { collectionTagline, tagTagline, tagTitle } from './tag-and-collection-pages';

describe('tag and collection page texts', () => {
  it('names a tag page and uses its description when it has one', () => {
    expect(tagTitle('Cars')).toBe('Cars Games');
    expect(tagTagline({ name: 'Cars', description: ' Fast ones. ' })).toBe('Fast ones.');
    expect(tagTagline({ name: 'Cars', description: '' })).toBe(
      'Free cars games to play in your browser.',
    );
  });

  it('counts the games of a collection', () => {
    expect(collectionTagline(1)).toBe('One game, picked by our team.');
    expect(collectionTagline(12)).toBe('12 games, picked by our team.');
  });
});
