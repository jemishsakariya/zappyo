import { SETTINGS_DEFAULTS } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { metadataProblemsOf, type MetadataCandidate } from './reports.rules.js';
import type { SeoSite } from './seo.rules.js';

const SITE: SeoSite = {
  siteName: 'Zappyo',
  tagline: 'Free online games.',
  settings: SETTINGS_DEFAULTS.seo,
  defaultSocialImageUrl: null,
};

const GOOD: MetadataCandidate = {
  subject: {
    template: 'game',
    title: 'Car Racing',
    description: 'Race cars around twisting tracks against the clock.',
  },
  overrides: null,
  hasOwnImage: true,
};

describe('metadataProblemsOf', () => {
  it('finds nothing wrong with a page that has a short title, a description and an image', () => {
    expect(metadataProblemsOf(GOOD, SITE)).toEqual([]);
  });

  it('reports a final title longer than search results show, from the template or the override', () => {
    const long = { ...GOOD, subject: { ...GOOD.subject, title: 'A'.repeat(70) } };
    expect(metadataProblemsOf(long, SITE)).toEqual([{ field: 'title', problem: 'TOO_LONG' }]);
    const override = {
      ...GOOD,
      overrides: { metaTitle: 'B'.repeat(61), metaDescription: null, hasImage: false },
    };
    expect(metadataProblemsOf(override, SITE)).toEqual([{ field: 'title', problem: 'TOO_LONG' }]);
    const shortOverride = {
      ...long,
      overrides: { metaTitle: 'Short', metaDescription: null, hasImage: false },
    };
    expect(metadataProblemsOf(shortOverride, SITE)).toEqual([]);
  });

  it('reports a missing description unless the override gives one', () => {
    const bare = { ...GOOD, subject: { ...GOOD.subject, description: '  ' } };
    expect(metadataProblemsOf(bare, SITE)).toEqual([{ field: 'description', problem: 'MISSING' }]);
    const fixed = {
      ...bare,
      overrides: { metaTitle: null, metaDescription: 'Fast racing.', hasImage: false },
    };
    expect(metadataProblemsOf(fixed, SITE)).toEqual([]);
  });

  it('reports an override description that search results would cut', () => {
    const long = {
      ...GOOD,
      overrides: { metaTitle: null, metaDescription: 'word '.repeat(40), hasImage: false },
    };
    expect(metadataProblemsOf(long, SITE)).toEqual([{ field: 'description', problem: 'TOO_LONG' }]);
  });

  it('reports a missing sharing image only when the page, its override and the site have none', () => {
    const noImage = { ...GOOD, hasOwnImage: false };
    expect(metadataProblemsOf(noImage, SITE)).toEqual([
      { field: 'socialImage', problem: 'MISSING' },
    ]);
    expect(
      metadataProblemsOf(
        { ...noImage, overrides: { metaTitle: null, metaDescription: null, hasImage: true } },
        SITE,
      ),
    ).toEqual([]);
    expect(
      metadataProblemsOf(noImage, {
        ...SITE,
        defaultSocialImageUrl: 'https://assets.example.com/d.webp',
      }),
    ).toEqual([]);
  });
});
