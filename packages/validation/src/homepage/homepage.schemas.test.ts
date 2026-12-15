import { describe, expect, it } from 'vitest';

import { HOMEPAGE_SECTION_TYPES } from './homepage-sections.schemas.js';
import {
  HOMEPAGE_SECTION_SETTINGS,
  ReorderHomepageSectionsBodySchema,
  ReplaceHomepageSectionGamesBodySchema,
  UpdateHomepageSectionBodySchema,
  parseHomepageSectionSettings,
  usesManualGames,
} from './homepage.schemas.js';
import { PublicHomepageSectionSchema } from './public-homepage.schemas.js';

const ID = '01a279cd-0000-7000-8000-000000000001';
const UPDATED_AT = '2026-12-15T10:00:00.000Z';

/** The settings each type needs beyond its defaults. */
const REQUIRED: Partial<Record<(typeof HOMEPAGE_SECTION_TYPES)[number], object>> = {
  CATEGORY: { categoryId: ID },
  COLLECTION: { collectionId: ID },
  PROMO_BANNER: { headline: 'Winter games', linkUrl: '/collection/winter', linkLabel: 'Play' },
};

describe('HOMEPAGE_SECTION_SETTINGS', () => {
  it('has a settings schema for every section type', () => {
    expect(Object.keys(HOMEPAGE_SECTION_SETTINGS).sort()).toEqual(
      [...HOMEPAGE_SECTION_TYPES].sort(),
    );
  });

  it.each(HOMEPAGE_SECTION_TYPES)(
    '%s accepts its required fields and fills in the rest',
    (type) => {
      const result = parseHomepageSectionSettings(type, REQUIRED[type] ?? {});
      expect(result.success).toBe(true);
    },
  );

  it('gives the prototype defaults', () => {
    expect(HOMEPAGE_SECTION_SETTINGS.FEATURED.parse({})).toEqual({
      source: 'AUTOMATIC',
      limit: 5,
      label: 'Game of the week',
    });
    expect(HOMEPAGE_SECTION_SETTINGS.TRENDING.parse({})).toMatchObject({ limit: 28, chipCount: 6 });
    expect(HOMEPAGE_SECTION_SETTINGS.NEW.parse({}).limit).toBe(10);
    expect(HOMEPAGE_SECTION_SETTINGS.MOST_PLAYED.parse({}).limit).toBe(9);
    expect(HOMEPAGE_SECTION_SETTINGS.CATEGORIES.parse({}).limit).toBe(8);
    expect(HOMEPAGE_SECTION_SETTINGS.AD_SLOT.parse({}).placementKey).toBe('home_leaderboard');
  });

  it('refuses a category or collection section without its target, and unknown fields', () => {
    expect(parseHomepageSectionSettings('CATEGORY', {}).success).toBe(false);
    expect(parseHomepageSectionSettings('COLLECTION', { collectionId: 'nope' }).success).toBe(
      false,
    );
    expect(parseHomepageSectionSettings('NEW', { limit: 10, colour: 'red' }).success).toBe(false);
  });

  it('keeps limits in range', () => {
    expect(parseHomepageSectionSettings('NEW', { limit: 0 }).success).toBe(false);
    expect(parseHomepageSectionSettings('NEW', { limit: 48 }).success).toBe(true);
    expect(parseHomepageSectionSettings('NEW', { limit: 49 }).success).toBe(false);
    expect(parseHomepageSectionSettings('FEATURED', { limit: 10 }).success).toBe(false);
  });

  it('allows site paths and https links only on a banner', () => {
    const banner = (linkUrl: string) =>
      parseHomepageSectionSettings('PROMO_BANNER', { ...REQUIRED.PROMO_BANNER, linkUrl }).success;
    expect(banner('/new-games')).toBe(true);
    expect(banner('https://example.com/page')).toBe(true);
    expect(banner('//evil.example.com')).toBe(false);
    expect(banner('javascript:alert(1)')).toBe(false);
    expect(banner('http://example.com')).toBe(false);
  });

  it('refuses a large tile listed twice', () => {
    expect(parseHomepageSectionSettings('TRENDING', { largeTilePositions: [1, 1] }).success).toBe(
      false,
    );
  });
});

describe('usesManualGames', () => {
  it('is true for a manual section and for an automatic type switched to hand-picked', () => {
    expect(usesManualGames('MANUAL', {})).toBe(true);
    expect(usesManualGames('NEW', { source: 'MANUAL' })).toBe(true);
    expect(usesManualGames('NEW', { source: 'AUTOMATIC' })).toBe(false);
    expect(usesManualGames('CATEGORY', { source: 'MANUAL' })).toBe(false);
  });
});

describe('section bodies', () => {
  it('needs a change and the loaded updatedAt to edit', () => {
    expect(UpdateHomepageSectionBodySchema.safeParse({ updatedAt: UPDATED_AT }).success).toBe(
      false,
    );
    expect(
      UpdateHomepageSectionBodySchema.safeParse({ isVisible: false, updatedAt: UPDATED_AT })
        .success,
    ).toBe(true);
  });

  it('refuses a section or a game listed twice', () => {
    expect(ReorderHomepageSectionsBodySchema.safeParse({ sectionIds: [ID, ID] }).success).toBe(
      false,
    );
    expect(
      ReplaceHomepageSectionGamesBodySchema.safeParse({ gameIds: [ID, ID], updatedAt: UPDATED_AT })
        .success,
    ).toBe(false);
  });
});

describe('PublicHomepageSectionSchema', () => {
  it('reads a section by its type', () => {
    const parsed = PublicHomepageSectionSchema.parse({
      key: 'intro',
      title: 'Free online games',
      type: 'SEO_TEXT',
      bodyHtml: '<p>Play</p>',
    });
    expect(parsed.type).toBe('SEO_TEXT');
    expect(
      PublicHomepageSectionSchema.safeParse({ key: 'x', title: 'x', type: 'SEO_TEXT' }).success,
    ).toBe(false);
  });
});
