import { describe, expect, it } from 'vitest';

import { headingAnchor, headingsOf, plainTextOfHtml } from './headings.js';

describe('headingAnchor', () => {
  it.each([
    ['How to play', 'how-to-play'],
    ['  Tips & Tricks!  ', 'tips-tricks'],
    ['Café crème', 'cafe-creme'],
    ['2048: the rules', '2048-the-rules'],
    ['???', 'section'],
    ['日本語', 'section'],
  ])('%s → %s', (text, anchor) => {
    expect(headingAnchor(text)).toBe(anchor);
  });

  it('keeps anchors short and never ends one with a hyphen', () => {
    const anchor = headingAnchor(`${'word '.repeat(30)}end`);
    expect(anchor.length).toBeLessThanOrEqual(60);
    expect(anchor.endsWith('-')).toBe(false);
  });

  it('numbers repeats within one document', () => {
    const taken = new Set<string>();
    expect(
      ['Intro', 'Intro', 'intro', 'Intro 2'].map((text) => headingAnchor(text, taken)),
    ).toEqual(['intro', 'intro-2', 'intro-3', 'intro-2-2']);
  });
});

describe('headingsOf', () => {
  it('lists h2 to h4 in order with their text and anchors, skipping empty ones', () => {
    const html = [
      '<h1>Title</h1>',
      '<h2>Getting <strong>started</strong></h2>',
      '<p>Text</p>',
      '<h3>Controls &amp; keys</h3>',
      '<h2></h2>',
      '<h4>Getting started</h4>',
      '<h5>Too deep</h5>',
    ].join('');
    expect(headingsOf(html)).toEqual([
      { level: 2, text: 'Getting started', anchor: 'getting-started' },
      { level: 3, text: 'Controls & keys', anchor: 'controls-keys' },
      { level: 4, text: 'Getting started', anchor: 'getting-started-2' },
    ]);
  });
});

describe('plainTextOfHtml', () => {
  it('reads character references and folds white space', () => {
    expect(plainTextOfHtml('<p>A&nbsp;&lt;b&gt; &#233;t&#xE9;\n  done</p>')).toBe('A <b> été done');
  });
});
