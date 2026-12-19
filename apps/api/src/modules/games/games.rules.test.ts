import { GAME_KEY_PATTERN } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import {
  copySlugCandidates,
  copyTitleOf,
  generateGameKey,
  isPrimaryCategoryValid,
  mediaKindFitsRole,
} from './games.rules.js';

describe('generateGameKey', () => {
  it('makes DNS-safe lowercase keys that start with g and match the database check', () => {
    for (let run = 0; run < 200; run += 1) {
      const key = generateGameKey();
      expect(key).toMatch(/^g[a-z0-9]{9}$/);
      expect(key).toMatch(GAME_KEY_PATTERN);
    }
  });

  it('draws every character from the random source', () => {
    expect(generateGameKey('g', () => 0)).toBe('gaaaaaaaaa');
    expect(generateGameKey('g', () => 35)).toBe('g999999999');
    expect(generateGameKey('s', () => 0)).toBe('saaaaaaaaa');
  });

  it('gives different keys', () => {
    const keys = new Set(Array.from({ length: 500 }, () => generateGameKey()));
    expect(keys.size).toBe(500);
  });
});

describe('isPrimaryCategoryValid', () => {
  it('needs the primary category to be one of the categories', () => {
    expect(isPrimaryCategoryValid('a', ['a', 'b'])).toBe(true);
    expect(isPrimaryCategoryValid('c', ['a', 'b'])).toBe(false);
    expect(isPrimaryCategoryValid(null, [])).toBe(true);
  });
});

describe('mediaKindFitsRole', () => {
  it('takes still images for image roles and a GIF for the preview', () => {
    expect(mediaKindFitsRole('ICON', 'IMAGE')).toBe(true);
    expect(mediaKindFitsRole('ICON', 'GIF')).toBe(false);
    expect(mediaKindFitsRole('PREVIEW_VIDEO', 'GIF')).toBe(true);
    expect(mediaKindFitsRole('PREVIEW_VIDEO', 'IMAGE')).toBe(false);
    expect(mediaKindFitsRole('SCREENSHOT', 'VIDEO')).toBe(false);
  });
});

describe('copies', () => {
  it('marks the title and keeps it within 120 characters', () => {
    expect(copyTitleOf('Puzzle Run')).toBe('Puzzle Run (copy)');
    expect(copyTitleOf('x'.repeat(120))).toHaveLength(120);
  });

  it('offers copy slugs within the length limit', () => {
    expect(copySlugCandidates('puzzle-run', 3)).toEqual([
      'puzzle-run-copy',
      'puzzle-run-copy-2',
      'puzzle-run-copy-3',
    ]);
    const long = copySlugCandidates('a'.repeat(80), 2);
    expect(long.every((slug) => slug.length <= 80)).toBe(true);
  });
});
