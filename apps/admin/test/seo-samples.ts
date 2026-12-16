import {
  SETTINGS_DEFAULTS,
  type AdminSeoMetadata,
  type AdminSeoSettings,
  type PublicSeo,
} from '@zappyo/validation';

/** Sample SEO fields for the SEO tests (P4-AD-01). */

/** The values a page gets: here those of Car Racing with no override. */
export function samplePublicSeo(overrides: Partial<PublicSeo> = {}): PublicSeo {
  return {
    title: 'Car Racing | Zappyo',
    description: 'Race fast cars through the city and beat the clock in this free browser game.',
    canonicalPath: '/games/car-racing',
    isIndexable: true,
    ogTitle: 'Car Racing | Zappyo',
    ogDescription: 'Race fast cars through the city and beat the clock in this free browser game.',
    ogImageUrl: 'https://assets.example.test/media/featured/1200.webp',
    disabledStructuredData: [],
    ...overrides,
  };
}

/** Car Racing's SEO fields, none set yet. */
export function sampleSeoMetadata(overrides: Partial<AdminSeoMetadata> = {}): AdminSeoMetadata {
  return {
    entityType: 'game',
    entityId: 'game-1',
    label: 'Car Racing',
    path: '/games/car-racing',
    metaTitle: null,
    metaDescription: null,
    canonicalPath: null,
    ogTitle: null,
    ogDescription: null,
    ogImage: null,
    structuredData: { disabledTypes: [] },
    isIndexable: true,
    socialImage: null,
    preview: samplePublicSeo(),
    defaults: samplePublicSeo(),
    warnings: [],
    updatedAt: null,
    ...overrides,
  };
}

/** The `seo` settings group as the admin panel reads it: the defaults, saved once (P4-AD-03). */
export function sampleSeoSettings(overrides: Partial<AdminSeoSettings> = {}): AdminSeoSettings {
  const { defaultSocialImageKey: _key, ...values } = SETTINGS_DEFAULTS.seo;
  return {
    values: { ...values, defaultSocialImageMediaId: null },
    defaultSocialImage: null,
    site: { siteName: 'Zappyo', tagline: 'Free games in your browser' },
    updatedAt: '2026-12-10T10:00:00.000Z',
    ...overrides,
  };
}
