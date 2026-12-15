import type { PublicGameSummary } from '@zappyo/validation';

/*
 * Sample games for the gallery pages. They are invented; their artwork is the category swatch, plus our own
 * icon on two of them.
 */

const ICON = '/brand/zappyo-icon.webp';

export const SAMPLE_CATEGORIES = [
  { slug: 'action', name: 'Action', colorHue: 25 },
  { slug: 'puzzle', name: 'Puzzle', colorHue: 200 },
  { slug: 'racing', name: 'Racing', colorHue: 60 },
  { slug: 'arcade', name: 'Arcade', colorHue: 330 },
  { slug: 'sports', name: 'Sports', colorHue: 145 },
  { slug: 'strategy', name: 'Strategy', colorHue: 275 },
] as const;

const TITLES = [
  'Block Drop',
  'Neon Drift',
  'Pocket Golf',
  'Star Hopper',
  'Tower Siege',
  'Word Garden',
  'Pixel Rally',
  'Bubble Pop Deluxe With A Long Name',
  'Moon Miner',
  'Card Clash',
  'Jelly Jump',
  'River Raft',
  'Sky Builder',
  'Maze Runner',
  'Fruit Stack',
  'Rocket Dash',
];

function sampleGame(title: string, index: number): PublicGameSummary {
  const category =
    index === 5 ? null : (SAMPLE_CATEGORIES[index % SAMPLE_CATEGORIES.length] ?? null);
  return {
    slug: title.toLowerCase().replaceAll(' ', '-'),
    title,
    shortDescription: `${title}: a sample game for the gallery.`,
    iconUrl: null,
    thumbnailUrl: index === 2 || index === 9 ? ICON : null,
    primaryCategory: category === null ? null : { ...category },
    badge: index % 7 === 0 ? 'NEW' : null,
    playsCount: 0,
    rating: index % 3 === 0 ? { likes: 90 + index, dislikes: 10, likePercent: 90 - index } : null,
    supportedDevices: ['DESKTOP', 'TABLET', 'PHONE'],
    publishedAt: '2026-12-01T10:00:00.000Z',
  };
}

export const SAMPLE_GAMES = TITLES.map(sampleGame);

/** Every badge, so the screenshot shows all three. */
export const BADGED_GAMES = SAMPLE_GAMES.slice(0, 3).map((game, index) => ({
  ...game,
  badge: (['NEW', 'HOT', 'TOP'] as const)[index] ?? null,
}));
