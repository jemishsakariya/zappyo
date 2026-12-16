import { describe, expect, it } from 'vitest';

import { SETTINGS_DEFAULTS, SeoSettingsSchema } from '../settings/settings.schemas.js';
import { fillTitleTemplate, TitleTemplateSchema } from './seo-templates.js';
import { SaveAdminSeoSettingsBodySchema, SaveSeoMetadataBodySchema } from './seo.schemas.js';

const VALUES = { title: 'Racing', siteName: 'Zappyo', tagline: 'Free games' };

describe('title templates', () => {
  it('fill every known variable', () => {
    expect(fillTitleTemplate('{title} Games | {siteName}', VALUES)).toBe('Racing Games | Zappyo');
    expect(fillTitleTemplate('{siteName}: {tagline}', VALUES)).toBe('Zappyo: Free games');
  });

  it('fold the spaces an empty value leaves', () => {
    expect(fillTitleTemplate('{title}  |  {siteName}', { ...VALUES, title: '  ' })).toBe(
      '| Zappyo',
    );
  });

  it('accept known variables only', () => {
    expect(TitleTemplateSchema.safeParse('{title} | {siteName}').success).toBe(true);
    expect(TitleTemplateSchema.safeParse('{name} | {siteName}').success).toBe(false);
    expect(TitleTemplateSchema.safeParse('{}').success).toBe(false);
    expect(TitleTemplateSchema.safeParse('   ').success).toBe(false);
  });
});

describe('the seo settings group', () => {
  it('has defaults that pass its own schema and keep the Phase 3 titles', () => {
    const defaults = SeoSettingsSchema.parse(SETTINGS_DEFAULTS.seo);
    expect(fillTitleTemplate(defaults.titleTemplates.category, VALUES)).toBe(
      'Racing Games | Zappyo',
    );
    expect(fillTitleTemplate(defaults.titleTemplates.home, VALUES)).toBe('Zappyo: Free games');
  });

  it('refuses a canonical origin with a path, a meta tag for a code, and a repeated host', () => {
    const invalid = (change: Record<string, unknown>) =>
      SeoSettingsSchema.safeParse({ ...SETTINGS_DEFAULTS.seo, ...change }).success;
    expect(invalid({ canonicalOrigin: 'https://zappyo.games' })).toBe(true);
    expect(invalid({ canonicalOrigin: 'https://zappyo.games/' })).toBe(false);
    expect(invalid({ canonicalOrigin: 'ftp://zappyo.games' })).toBe(false);
    expect(invalid({ googleSiteVerification: '<meta name="x">' })).toBe(false);
    expect(invalid({ trustedLinkHosts: ['example.com', 'example.com'] })).toBe(false);
    expect(invalid({ robotsDisallowedPaths: ['no-slash'] })).toBe(false);
    expect(invalid({ robotsDisallowedPaths: ['/old/', '/*.json$'] })).toBe(true);
  });
});

describe('the seo settings as the admin panel saves them', () => {
  const { defaultSocialImageKey: _key, ...rest } = SETTINGS_DEFAULTS.seo;
  const values = { ...rest, defaultSocialImageMediaId: null };

  it('takes the default social image as a media id, never a storage key', () => {
    expect(SaveAdminSeoSettingsBodySchema.safeParse({ values, updatedAt: null }).success).toBe(
      true,
    );
    const withKey = { ...values, defaultSocialImageKey: 'media/2026/12/x/w1200.webp' };
    expect(
      SaveAdminSeoSettingsBodySchema.safeParse({ values: withKey, updatedAt: null }).success,
    ).toBe(false);
    const notAnId = { ...values, defaultSocialImageMediaId: 'media/x' };
    expect(
      SaveAdminSeoSettingsBodySchema.safeParse({ values: notAnId, updatedAt: null }).success,
    ).toBe(false);
  });
});

describe('saving one item’s SEO fields', () => {
  const body = {
    metaTitle: 'Play it',
    metaDescription: null,
    canonicalPath: null,
    ogTitle: null,
    ogDescription: null,
    ogImageMediaId: null,
    structuredData: { disabledTypes: [] },
    updatedAt: null,
  };

  it('takes a site path as canonical, never a full URL', () => {
    expect(
      SaveSeoMetadataBodySchema.safeParse({ ...body, canonicalPath: '/games/x' }).success,
    ).toBe(true);
    for (const canonicalPath of [
      'https://elsewhere.example/x',
      '//elsewhere.example/x',
      'games/x',
    ]) {
      expect(SaveSeoMetadataBodySchema.safeParse({ ...body, canonicalPath }).success).toBe(false);
    }
  });

  it('refuses unknown fields and repeated structured-data types', () => {
    expect(SaveSeoMetadataBodySchema.safeParse({ ...body, robots: 'noindex' }).success).toBe(false);
    const repeated = { disabledTypes: ['FAQPage', 'FAQPage'] };
    expect(SaveSeoMetadataBodySchema.safeParse({ ...body, structuredData: repeated }).success).toBe(
      false,
    );
  });
});
