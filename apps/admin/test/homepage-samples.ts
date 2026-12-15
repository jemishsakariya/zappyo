import {
  HOMEPAGE_GAME_SECTION_TYPES,
  HOMEPAGE_MANUAL_GAMES_TYPES,
  HOMEPAGE_SECTION_SETTINGS,
  HOMEPAGE_SECTION_TYPES,
  type AdminCollectionGame,
  type AdminHomepageSection,
  type HomepageSectionType,
  type HomepageSectionTypeInfo,
} from '@zappyo/validation';

/** Sample homepage sections and section types for the homepage tests. */

const GAME_TYPES: ReadonlySet<HomepageSectionType> = new Set(HOMEPAGE_GAME_SECTION_TYPES);
const MANUAL_TYPES: ReadonlySet<HomepageSectionType> = new Set(HOMEPAGE_MANUAL_GAMES_TYPES);
const PER_VISITOR_TYPES: ReadonlySet<HomepageSectionType> = new Set([
  'RECENTLY_PLAYED',
  'FAVORITES',
]);

/** Every type, as `GET /homepage/section-types` answers. */
export function sampleSectionTypes(): HomepageSectionTypeInfo[] {
  return HOMEPAGE_SECTION_TYPES.map((type) => {
    const defaults = HOMEPAGE_SECTION_SETTINGS[type].safeParse({});
    return {
      type,
      hasGames: GAME_TYPES.has(type),
      allowsManualGames: MANUAL_TYPES.has(type),
      isPerVisitor: PER_VISITOR_TYPES.has(type),
      defaultSettings: defaults.success ? defaults.data : null,
    };
  });
}

export function sampleSectionGame(
  overrides: Partial<AdminCollectionGame> = {},
): AdminCollectionGame {
  const id = overrides.id ?? 'car-racing';
  return {
    id,
    slug: id,
    title: 'Car Racing',
    status: 'PUBLISHED',
    isVisibleToPlayers: true,
    thumbnail: null,
    ...overrides,
  };
}

export function sampleSection(overrides: Partial<AdminHomepageSection> = {}): AdminHomepageSection {
  const id = overrides.id ?? 'trending';
  const type = overrides.type ?? 'TRENDING';
  const defaults = HOMEPAGE_SECTION_SETTINGS[type].safeParse({});
  return {
    id,
    key: id,
    title: 'Trending now',
    type,
    settings: defaults.success ? defaults.data : {},
    isVisible: true,
    sortOrder: 0,
    games: [],
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-02T10:00:00.000Z',
    ...overrides,
  };
}

/** Featured (hand-picked, one game), Trending, Developer call (hidden). */
export function sampleSections(): AdminHomepageSection[] {
  return [
    sampleSection({
      id: 'featured',
      title: 'Featured',
      type: 'FEATURED',
      settings: { source: 'MANUAL', limit: 5, label: 'Game of the week' },
      games: [sampleSectionGame()],
      sortOrder: 0,
    }),
    sampleSection({ id: 'trending', title: 'Trending now', sortOrder: 1 }),
    sampleSection({
      id: 'developer-cta',
      title: 'Make games?',
      type: 'DEVELOPER_CTA',
      isVisible: false,
      sortOrder: 2,
    }),
  ];
}
