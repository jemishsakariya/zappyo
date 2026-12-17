import { GAME_KEY_PATTERN } from '@zappyo/validation';
import { isValidSlug } from '@zappyo/utilities';
import { describe, expect, it } from 'vitest';

import { DEMO_BLOG_POST, DEMO_CATEGORIES, DEMO_GAMES, numbersFrom } from './demo-catalog.js';

describe('the demo catalogue', () => {
  it('has enough games to fill every homepage section and a few pages of lists', () => {
    expect(DEMO_CATEGORIES.length).toBeGreaterThanOrEqual(8);
    expect(DEMO_GAMES.length).toBeGreaterThanOrEqual(40);
  });

  it('gives every category and game a valid slug, once', () => {
    const slugs = [...DEMO_CATEGORIES, ...DEMO_GAMES].map((item) => item.slug);
    expect(slugs.every(isValidSlug)).toBe(true);
    expect(new Set(DEMO_CATEGORIES.map((category) => category.slug)).size).toBe(
      DEMO_CATEGORIES.length,
    );
    expect(new Set(DEMO_GAMES.map((game) => game.slug)).size).toBe(DEMO_GAMES.length);
  });

  it('gives every game a game-host name of its own and only known categories', () => {
    const keys = DEMO_GAMES.map((game) => game.gameKey);
    expect(keys.every((key) => GAME_KEY_PATTERN.test(key))).toBe(true);
    expect(new Set(keys).size).toBe(keys.length);
    const known = new Set(DEMO_CATEGORIES.map((category) => category.slug));
    for (const game of DEMO_GAMES) {
      expect(game.categorySlugs.length).toBeGreaterThan(0);
      expect(
        game.categorySlugs.every((slug) => known.has(slug)),
        game.title,
      ).toBe(true);
    }
  });

  it('puts every category to use, and a few games in the last week', () => {
    for (const category of DEMO_CATEGORIES) {
      expect(DEMO_GAMES.some((game) => game.categorySlugs.includes(category.slug))).toBe(true);
    }
    expect(DEMO_GAMES.filter((game) => game.publishedDaysAgo < 7).length).toBeGreaterThanOrEqual(6);
  });

  it('has the same numbers every run, and fewer dislikes than likes', () => {
    expect(DEMO_GAMES.map((game) => game.plays)).toEqual(DEMO_GAMES.map((game) => game.plays));
    const first = numbersFrom(3);
    const second = numbersFrom(3);
    expect([first(), first()]).toEqual([second(), second()]);
    for (const game of DEMO_GAMES) {
      expect(game.dislikes).toBeLessThan(game.likes);
    }
  });

  it('has one blog post with a valid slug and plain paragraphs (P8-FE-01)', () => {
    expect(isValidSlug(DEMO_BLOG_POST.slug)).toBe(true);
    expect(DEMO_BLOG_POST.paragraphs.length).toBeGreaterThanOrEqual(3);
    expect(DEMO_BLOG_POST.paragraphs.some((paragraph) => /[<>&]/u.test(paragraph))).toBe(false);
  });
});
