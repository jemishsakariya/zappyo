import { describe, expect, it } from 'vitest';

import { SLUG_MAX_LENGTH, createSlug, isValidSlug } from './slug.js';

describe('createSlug', () => {
  it('lowercases words and joins them with hyphens', () => {
    expect(createSlug('Turbo Drift Rally')).toBe('turbo-drift-rally');
  });

  it('removes accents and apostrophes', () => {
    expect(createSlug("Super Mario's Café!")).toBe('super-marios-cafe');
  });

  it('turns an ampersand into the word "and"', () => {
    expect(createSlug('Cats & Dogs')).toBe('cats-and-dogs');
  });

  it('collapses repeated separators and trims them from both ends', () => {
    expect(createSlug('  --Hello___World!!  ')).toBe('hello-world');
  });

  it('keeps digits', () => {
    expect(createSlug('2048 Classic')).toBe('2048-classic');
  });

  it('returns an empty string for empty input', () => {
    expect(createSlug('')).toBe('');
    expect(createSlug('   !!! ')).toBe('');
  });

  it('returns an empty string for text with no Latin letters or digits', () => {
    expect(createSlug('数独')).toBe('');
    expect(createSlug('Судоку')).toBe('');
  });

  it('keeps the Latin part of mixed text', () => {
    expect(createSlug('Sudoku 数独 Classic')).toBe('sudoku-classic');
  });

  it('stops at the last whole word before the maximum length', () => {
    const slug = createSlug('word '.repeat(40));
    expect(slug.length).toBeLessThanOrEqual(SLUG_MAX_LENGTH);
    expect(slug.endsWith('-')).toBe(false);
    expect(slug.split('-').every((word) => word === 'word')).toBe(true);
  });

  it('cuts a single word that is longer than the maximum', () => {
    expect(createSlug('a'.repeat(200))).toBe('a'.repeat(SLUG_MAX_LENGTH));
  });

  it('always produces a valid slug or an empty string', () => {
    const inputs = ['Ünïcödé Gämé', 'a--b', 'Hello, World', '__x__', 'Level 10: Boss!'];
    for (const input of inputs) {
      const slug = createSlug(input);
      expect(slug === '' || isValidSlug(slug)).toBe(true);
    }
  });
});

describe('isValidSlug', () => {
  it('accepts lowercase words joined by single hyphens', () => {
    expect(isValidSlug('turbo-drift-rally')).toBe(true);
  });

  it('refuses uppercase, spaces, double hyphens and edge hyphens', () => {
    for (const value of ['Turbo', 'turbo drift', 'turbo--drift', '-turbo', 'turbo-', '']) {
      expect(isValidSlug(value)).toBe(false);
    }
  });

  it('refuses a slug longer than the maximum', () => {
    expect(isValidSlug('a'.repeat(SLUG_MAX_LENGTH + 1))).toBe(false);
  });
});
