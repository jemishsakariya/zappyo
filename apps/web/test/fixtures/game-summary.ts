import type { PublicGameSummary } from '@zappyo/validation';

/** A published game as a tile or card receives it; override what a test needs. */
export function gameSummary(overrides: Partial<PublicGameSummary> = {}): PublicGameSummary {
  return {
    slug: 'block-drop',
    title: 'Block Drop',
    shortDescription: 'Stack falling blocks and clear lines.',
    iconUrl: null,
    thumbnailUrl: 'https://assets.example.test/media/2026/12/block-drop/w1280.webp',
    primaryCategory: { slug: 'puzzle', name: 'Puzzle', colorHue: 200 },
    badge: null,
    playsCount: 0,
    rating: null,
    supportedDevices: ['DESKTOP', 'TABLET', 'PHONE'],
    publishedAt: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}
