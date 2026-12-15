/**
 * Contracts of the admin homepage routes, `/v1/admin/homepage…` (kyp/backend/api-design.md, homepage;
 * decision BE-0017). The homepage is an ordered list of sections. Each section has a type, and each type has
 * its own `settings`, checked by the schema in `HOMEPAGE_SECTION_SETTINGS`. The public shape is in
 * public-homepage.schemas.ts; the type list is in homepage-sections.schemas.ts.
 */
import { z } from 'zod';

import { AdminCollectionGameSchema } from '../collections/collections.schemas.js';
import { IdSchema } from '../common/ids.js';
import { LoadedUpdatedAtSchema, atLeastOneChange } from '../common/updates.js';
import {
  HomepageSectionTypeSchema,
  type HomepageSectionType,
} from './homepage-sections.schemas.js';

/** The most sections the homepage holds, and the most games one section shows. */
export const HOMEPAGE_MAX_SECTIONS = 40;
export const HOMEPAGE_SECTION_MAX_GAMES = 48;

/**
 * Where a game section's games come from: `AUTOMATIC` follows the type's rule (BE-0017), `MANUAL` shows the
 * section's hand-picked list (`PUT …/games`) in its order.
 */
export const HOMEPAGE_GAME_SOURCES = ['AUTOMATIC', 'MANUAL'] as const;
export const HomepageGameSourceSchema = z.enum(HOMEPAGE_GAME_SOURCES);

function limitSchema(defaultValue: number, max = HOMEPAGE_SECTION_MAX_GAMES) {
  return z.number().int().min(1).max(max).default(defaultValue);
}

const shortText = (max: number) => z.string().trim().max(max, `Use at most ${max} characters.`);

/** A link the website follows: a path on the site (`/new-games`) or an `https` address. */
export const HomepageLinkSchema = z
  .string()
  .trim()
  .max(500)
  .refine(
    (value) => /^\/(?!\/)[^\s]*$/.test(value) || /^https:\/\/[^\s/]+(\/[^\s]*)?$/.test(value),
    'Use a path on the site (starting with /) or an https address.',
  );

const ColorHueSchema = z.number().int().min(0).max(359);

/** The settings of each section type. Every field has a default, so `{}` is valid for most types. */
export const HOMEPAGE_SECTION_SETTINGS = {
  /** The hero and the tiles beside it: the first game is the hero. */
  FEATURED: z.strictObject({
    source: HomepageGameSourceSchema.default('AUTOMATIC'),
    limit: limitSchema(5, 9),
    /** The line above the hero's title, such as "Game of the week". */
    label: shortText(60).default('Game of the week'),
  }),
  TRENDING: z.strictObject({
    source: HomepageGameSourceSchema.default('AUTOMATIC'),
    limit: limitSchema(28),
    /** Positions (1 = first) of the tiles shown 2×2. */
    largeTilePositions: z
      .array(z.number().int().min(1).max(HOMEPAGE_SECTION_MAX_GAMES))
      .max(8)
      .refine(
        (positions) => new Set(positions).size === positions.length,
        'List each position once.',
      )
      .default([1, 12]),
    /** How many featured categories show as chips beside the title; 0 for none. */
    chipCount: z.number().int().min(0).max(12).default(6),
  }),
  NEW: z.strictObject({
    source: HomepageGameSourceSchema.default('AUTOMATIC'),
    limit: limitSchema(10),
  }),
  MOST_PLAYED: z.strictObject({
    source: HomepageGameSourceSchema.default('AUTOMATIC'),
    limit: limitSchema(9),
  }),
  RECOMMENDED: z.strictObject({
    source: HomepageGameSourceSchema.default('AUTOMATIC'),
    limit: limitSchema(12),
  }),
  /** Filled by the website from the visitor's own history. */
  RECENTLY_PLAYED: z.strictObject({ limit: limitSchema(10, 24) }),
  /** Filled by the website from the visitor's own favourites. */
  FAVORITES: z.strictObject({ limit: limitSchema(12, 24) }),
  /** Featured categories, in tree order. */
  CATEGORIES: z.strictObject({ limit: limitSchema(8, 24) }),
  /** One category's games, in the Popular order. */
  CATEGORY: z.strictObject({ categoryId: IdSchema, limit: limitSchema(12) }),
  /** One published collection's games, in its order. */
  COLLECTION: z.strictObject({ collectionId: IdSchema, limit: limitSchema(12) }),
  /** A hand-picked list. */
  MANUAL: z.strictObject({ limit: limitSchema(12) }),
  PROMO_BANNER: z.strictObject({
    headline: shortText(80).min(1, 'Must not be empty.'),
    text: shortText(200).default(''),
    linkUrl: HomepageLinkSchema,
    linkLabel: shortText(40).min(1, 'Must not be empty.'),
    colorHue: ColorHueSchema.nullable().default(null),
  }),
  /** Rich text, cleaned by the server's sanitiser before it is stored. */
  SEO_TEXT: z.strictObject({
    bodyHtml: z.string().max(20_000, 'Use at most 20,000 characters.').default(''),
  }),
  /** The reserved space of an ad placement (filled in Phase 5). */
  AD_SLOT: z.strictObject({
    placementKey: z
      .string()
      .regex(/^[a-z][a-z0-9_]{0,63}$/, 'Use lower-case letters, digits and _.')
      .default('home_leaderboard'),
  }),
  /** The "Make games?" block, linking to the developer submission page. */
  DEVELOPER_CTA: z.strictObject({
    heading: shortText(80).min(1, 'Must not be empty.').default('Make games?'),
    text: shortText(300).default(
      'Unity WebGL, Phaser, Godot, Construct and plain HTML5 builds are supported. Send us your game for review and publication.',
    ),
    linkLabel: shortText(40).min(1, 'Must not be empty.').default('Submit your game'),
  }),
} as const satisfies Record<HomepageSectionType, z.ZodType>;

export type HomepageSectionSettingsOf<Type extends HomepageSectionType> = z.infer<
  (typeof HOMEPAGE_SECTION_SETTINGS)[Type]
>;

/** The types whose games come from a list of games (automatic or hand-picked). */
export const HOMEPAGE_GAME_SECTION_TYPES = [
  'FEATURED',
  'TRENDING',
  'NEW',
  'MOST_PLAYED',
  'RECOMMENDED',
  'CATEGORY',
  'COLLECTION',
  'MANUAL',
] as const satisfies readonly HomepageSectionType[];

/** The types that may have a hand-picked game list (`PUT …/games`). */
export const HOMEPAGE_MANUAL_GAMES_TYPES = [
  'FEATURED',
  'TRENDING',
  'NEW',
  'MOST_PLAYED',
  'RECOMMENDED',
  'MANUAL',
] as const satisfies readonly HomepageSectionType[];

const MANUAL_GAMES_TYPES: ReadonlySet<string> = new Set(HOMEPAGE_MANUAL_GAMES_TYPES);
const ManualSourceSchema = z.object({ source: z.literal('MANUAL') });

/** True when the section shows its hand-picked games rather than the type's rule. */
export function usesManualGames(type: HomepageSectionType, settings: unknown): boolean {
  if (type === 'MANUAL') {
    return true;
  }
  return MANUAL_GAMES_TYPES.has(type) && ManualSourceSchema.safeParse(settings).success;
}

/** Checks a section's settings against its type and fills in the defaults. */
export function parseHomepageSectionSettings(
  type: HomepageSectionType,
  settings: unknown,
): z.ZodSafeParseResult<Record<string, unknown>> {
  const schema: z.ZodType<Record<string, unknown>> = HOMEPAGE_SECTION_SETTINGS[type];
  return schema.safeParse(settings);
}

const SectionTitleSchema = z
  .string()
  .trim()
  .min(1, 'Must not be empty.')
  .max(80, 'Use at most 80 characters.');

/** Settings as sent: checked against the section's type by the server. */
const SettingsInputSchema = z.record(z.string(), z.unknown());

export const AdminHomepageSectionSchema = z.object({
  id: IdSchema,
  /** A stable name: the seed's (`featured`, `trending`) or one made from the title. */
  key: z.string(),
  title: z.string(),
  type: HomepageSectionTypeSchema,
  /** The type's settings, defaults filled in (`HOMEPAGE_SECTION_SETTINGS`). */
  settings: z.record(z.string(), z.unknown()),
  isVisible: z.boolean(),
  sortOrder: z.number().int(),
  /** The hand-picked games in order (games in the bin left out); empty for types without a list. */
  games: z.array(AdminCollectionGameSchema),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

/** `GET /v1/admin/homepage/sections`: every section in homepage order. */
export const AdminHomepageSectionListSchema = z.object({
  data: z.array(AdminHomepageSectionSchema),
});

/** `GET /v1/admin/homepage/section-types`: what the section editor offers. */
export const HomepageSectionTypeInfoSchema = z.object({
  type: HomepageSectionTypeSchema,
  /** Shows games. */
  hasGames: z.boolean(),
  /** May show a hand-picked list (`source: MANUAL`, or always for `MANUAL`). */
  allowsManualGames: z.boolean(),
  /** Filled by the website for each visitor; the API sends only its settings. */
  isPerVisitor: z.boolean(),
  /** The settings a new section of this type starts with (`null` when a field must be chosen). */
  defaultSettings: z.record(z.string(), z.unknown()).nullable(),
});
export const HomepageSectionTypeListSchema = z.object({
  data: z.array(HomepageSectionTypeInfoSchema),
});

export const HomepageSectionParamsSchema = z.object({ sectionId: IdSchema });

export const CreateHomepageSectionBodySchema = z.strictObject({
  title: SectionTitleSchema,
  type: HomepageSectionTypeSchema,
  settings: SettingsInputSchema.default({}),
  isVisible: z.boolean().default(true),
});

export const UpdateHomepageSectionBodySchema = z
  .strictObject({
    title: SectionTitleSchema.optional(),
    /** A new type needs settings that fit it (sent here, or its defaults). */
    type: HomepageSectionTypeSchema.optional(),
    settings: SettingsInputSchema.optional(),
    isVisible: z.boolean().optional(),
    updatedAt: LoadedUpdatedAtSchema,
  })
  .refine(atLeastOneChange, { message: 'Change at least one field.' });

/** `PUT /v1/admin/homepage/sections/order`: every section, once, in its new order. */
export const ReorderHomepageSectionsBodySchema = z.strictObject({
  sectionIds: z
    .array(IdSchema)
    .min(1)
    .max(HOMEPAGE_MAX_SECTIONS)
    .refine((ids) => new Set(ids).size === ids.length, 'Each section may appear once.'),
});

/** `PUT /v1/admin/homepage/sections/{sectionId}/games`: the whole hand-picked list, in order. */
export const ReplaceHomepageSectionGamesBodySchema = z.strictObject({
  gameIds: z
    .array(IdSchema)
    .max(HOMEPAGE_SECTION_MAX_GAMES, `A section holds at most ${HOMEPAGE_SECTION_MAX_GAMES} games.`)
    .refine((ids) => new Set(ids).size === ids.length, 'Each game may appear once.'),
  updatedAt: LoadedUpdatedAtSchema,
});

export type HomepageGameSource = z.infer<typeof HomepageGameSourceSchema>;
export type AdminHomepageSection = z.infer<typeof AdminHomepageSectionSchema>;
export type HomepageSectionTypeInfo = z.infer<typeof HomepageSectionTypeInfoSchema>;
export type CreateHomepageSectionBody = z.infer<typeof CreateHomepageSectionBodySchema>;
export type UpdateHomepageSectionBody = z.infer<typeof UpdateHomepageSectionBodySchema>;
export type ReorderHomepageSectionsBody = z.infer<typeof ReorderHomepageSectionsBodySchema>;
export type ReplaceHomepageSectionGamesBody = z.infer<typeof ReplaceHomepageSectionGamesBodySchema>;
