import { describe, expect, it } from 'vitest';

import { READING_WORDS_PER_MINUTE, readingTimeMinutes, tableOfContents } from './blogs.rules.js';

function words(count: number): string {
  return `<p>${Array.from({ length: count }, () => 'word').join(' ')}</p>`;
}

describe('readingTimeMinutes', () => {
  it('is at least one minute, even for an empty post', () => {
    expect(readingTimeMinutes('')).toBe(1);
    expect(readingTimeMinutes(words(10))).toBe(1);
  });

  it('rounds up by the reading speed and ignores tags', () => {
    expect(readingTimeMinutes(words(READING_WORDS_PER_MINUTE))).toBe(1);
    expect(readingTimeMinutes(words(READING_WORDS_PER_MINUTE + 1))).toBe(2);
    expect(readingTimeMinutes(`<h2>Two words</h2>${words(1_000)}`)).toBe(6);
  });
});

describe('tableOfContents', () => {
  it('lists the headings with stable, unique anchors', () => {
    const html = '<h2>Rules</h2><p>x</p><h3>Scoring &amp; levels</h3><h2>Rules</h2>';
    expect(tableOfContents(html)).toEqual([
      { level: 2, text: 'Rules', anchor: 'rules' },
      { level: 3, text: 'Scoring & levels', anchor: 'scoring-levels' },
      { level: 2, text: 'Rules', anchor: 'rules-2' },
    ]);
    // The same content always gives the same anchors.
    expect(tableOfContents(html)).toEqual(tableOfContents(html));
  });
});
