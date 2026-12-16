import { describe, expect, it } from 'vitest';

import { diffWords, htmlToText } from './text-diff';

/** The parts as compact text: [+added] and [-removed]. */
function shown(before: string, after: string): string {
  return diffWords(before, after)
    .map((part) => {
      if (part.kind === 'added') {
        return `[+${part.text}]`;
      }
      return part.kind === 'removed' ? `[-${part.text}]` : part.text;
    })
    .join('');
}

describe('diffWords', () => {
  it('marks added and removed words, and keeps the rest', () => {
    expect(shown('We make games.', 'We make fun games.')).toBe('We make [+fun ]games.');
    expect(shown('We make fun games.', 'We make games.')).toBe('We make [-fun ]games.');
    expect(shown('Play free games online', 'Play great games online')).toBe(
      'Play [-free][+great] games online',
    );
  });

  it('handles empty texts and equal texts', () => {
    expect(diffWords('', '')).toEqual([]);
    expect(diffWords('', 'New')).toEqual([{ kind: 'added', text: 'New' }]);
    expect(diffWords('Old', '')).toEqual([{ kind: 'removed', text: 'Old' }]);
    expect(diffWords('Same text', 'Same text')).toEqual([{ kind: 'same', text: 'Same text' }]);
  });

  it('finds the changes in the middle of longer texts', () => {
    const before = 'one two three four five six seven eight nine ten';
    const after = 'one two 3 four five six eight nine ten eleven';
    expect(shown(before, after)).toBe(
      'one two [-three][+3] four five six [-seven ]eight nine ten[+ eleven]',
    );
  });

  it('gives back both texts whole whatever the edit', () => {
    const before = 'a b c d e f g h';
    const after = 'h g f e d c b a';
    const parts = diffWords(before, after);
    const kept = (kind: 'added' | 'removed'): string =>
      parts
        .filter((part) => part.kind !== kind)
        .map((part) => part.text)
        .join('');
    expect(kept('added')).toBe(before);
    expect(kept('removed')).toBe(after);
  });
});

describe('htmlToText', () => {
  it('reads the text, one line per block, without the markup', () => {
    expect(
      htmlToText(
        '<h2>About</h2><p>We make <strong>games</strong>.</p><ul><li>One</li><li>Two</li></ul>',
      ),
    ).toBe('About\nWe make games.\nOne\nTwo');
    expect(htmlToText('<p>Line<br>break</p>')).toBe('Line\nbreak');
    expect(htmlToText('')).toBe('');
  });
});
