import { describe, expect, it } from 'vitest';

import { cutDescription, pageDescription, pageSuffix, withPageSuffix } from './seo-text';

const LONG =
  'Race through neon streets, drift around tight corners and beat the clock in this fast arcade racer. ' +
  'Unlock new cars, tune them and set records on every track of the city at night.';

describe('the page suffix', () => {
  it('is added from page 2 on', () => {
    expect(pageSuffix(1)).toBe('');
    expect(withPageSuffix('Racing Games | Zappyo', 1)).toBe('Racing Games | Zappyo');
    expect(withPageSuffix('Racing Games | Zappyo', 2)).toBe('Racing Games | Zappyo — Page 2');
  });
});

describe('cutDescription', () => {
  it('keeps a text that fits, with its spaces tidied', () => {
    expect(cutDescription('Fast   cars and\n tight corners.')).toBe('Fast cars and tight corners.');
  });

  it('cuts near 155 characters at a space, never inside a word', () => {
    const cut = cutDescription(LONG);
    expect(cut.length).toBeLessThanOrEqual(155);
    expect(cut.endsWith('…')).toBe(true);
    const kept = cut.slice(0, -1);
    expect(LONG.startsWith(kept)).toBe(true);
    // The character after the kept text is a space: the cut is between two words.
    expect(LONG.charAt(kept.length)).toBe(' ');
  });

  it('drops a comma or dash left at the cut', () => {
    expect(cutDescription('Alpha beta, gamma delta', 12)).toBe('Alpha beta…');
  });

  it('cuts one long word at the limit when there is no space', () => {
    expect(cutDescription('x'.repeat(200), 20)).toBe(`${'x'.repeat(19)}…`);
  });
});

describe('pageDescription', () => {
  it('keeps the suffix within the limit', () => {
    const description = pageDescription(LONG, 3);
    expect(description.endsWith(' — Page 3')).toBe(true);
    expect(description.length).toBeLessThanOrEqual(155);
    expect(pageDescription('Fast cars.', 1)).toBe('Fast cars.');
  });
});
