import { describe, expect, it } from 'vitest';

import {
  ageName,
  engineName,
  formatReleaseMonth,
  languageName,
  lastUpdatedAt,
} from './game-details';

describe('game details', () => {
  it('names the engines players know, and none for a delivery method', () => {
    expect(engineName('GODOT')).toBe('Godot');
    expect(engineName('UNITY_WEBGL')).toBe('Unity');
    expect(engineName('EXTERNAL_IFRAME')).toBeNull();
    expect(engineName('CUSTOM')).toBeNull();
  });

  it('names the age classification and the language', () => {
    expect(ageName('ALL_AGES')).toBe('All ages');
    expect(ageName('MATURE')).toBe('Mature');
    expect(languageName('en')).toBe('English');
    expect(languageName('pt-BR')).toBe('Brazilian Portuguese');
    expect(languageName('not a tag')).toBe('not a tag');
  });

  it('writes the release month the same for every visitor', () => {
    expect(formatReleaseMonth('2026-07-01')).toBe('Jul 2026');
    expect(formatReleaseMonth('2026-12-31')).toBe('Dec 2026');
  });

  it('dates the page by its content, or else by its publication', () => {
    const publishedAt = '2026-12-01T10:00:00.000Z';
    expect(lastUpdatedAt({ publishedAt, contentUpdatedAt: null })).toBe(publishedAt);
    expect(lastUpdatedAt({ publishedAt, contentUpdatedAt: '2026-12-10T10:00:00.000Z' })).toBe(
      '2026-12-10T10:00:00.000Z',
    );
  });
});
