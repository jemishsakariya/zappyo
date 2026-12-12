import { INTEGRATION_METHODS, SLUG_MAX_LENGTH, SlugSchema } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { INTEGRATION_METHOD_OPTIONS, landingTab, suggestSlug } from './new-game';

describe('INTEGRATION_METHOD_OPTIONS', () => {
  it('offers every integration method once, each with a line of help', () => {
    expect(INTEGRATION_METHOD_OPTIONS.map((option) => option.value)).toEqual([
      ...INTEGRATION_METHODS,
    ]);
    for (const option of INTEGRATION_METHOD_OPTIONS) {
      expect(option.hint?.length ?? 0).toBeGreaterThan(20);
    }
  });
});

describe('landingTab', () => {
  it('opens a hosted game on Builds and an external one on Game configuration', () => {
    expect(landingTab('ZIP_UPLOAD')).toBe('builds');
    expect(landingTab('FOLDER_UPLOAD')).toBe('builds');
    expect(landingTab('CUSTOM')).toBe('builds');
    expect(landingTab('EXTERNAL_URL')).toBe('configuration');
  });
});

describe('suggestSlug', () => {
  it('adds the first free number from 2', () => {
    expect(suggestSlug('car-racing', new Set(['car-racing']))).toBe('car-racing-2');
    expect(suggestSlug('car-racing', new Set(['car-racing', 'car-racing-2', 'car-racing-3']))).toBe(
      'car-racing-4',
    );
  });

  it('shortens a long slug so the suggestion is still a valid slug', () => {
    const long = `${'a'.repeat(70)}-bcdefghij`;
    expect(long).toHaveLength(SLUG_MAX_LENGTH);
    const suggestion = suggestSlug(long, new Set([long]));
    expect(suggestion).toHaveLength(SLUG_MAX_LENGTH);
    expect(suggestion.endsWith('-2')).toBe(true);
    expect(SlugSchema.safeParse(suggestion).success).toBe(true);
  });

  it('never leaves a double hyphen where it cut', () => {
    // Cutting 78 characters ends on the hyphen at position 78: it goes, so "-2" follows a letter.
    const long = `${'a'.repeat(77)}-xyz`;
    const suggestion = suggestSlug(long, new Set());
    expect(suggestion).toBe(`${'a'.repeat(77)}-2`);
    expect(SlugSchema.safeParse(suggestion).success).toBe(true);
  });
});
