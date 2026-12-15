import {
  CreateHomepageSectionBodySchema,
  HOMEPAGE_SECTION_SETTINGS,
  HomepageSectionTypeSchema,
  usesManualGames,
  type AdminCollectionGame,
  type AdminHomepageSection,
  type HomepageSectionType,
  type HomepageSectionTypeInfo,
} from '@zappyo/validation';
import { z } from 'zod';

/*
 * What the admin reads about each homepage section type (kyp/adminpanel/screens.md, homepage), and the
 * section form's rules. The types themselves, and the settings each one has, come from the API and from
 * `HOMEPAGE_SECTION_SETTINGS` in `@zappyo/validation` (decision BE-0017): nothing here lists them again,
 * so a type added there shows up with its own name until it gets a label here.
 */

type TypeText = {
  /** The name in the type select and the section list. */
  label: string;
  /** One line under the type select: what the section shows on the homepage. */
  description: string;
};

const TYPE_TEXT: Partial<Record<HomepageSectionType, TypeText>> = {
  FEATURED: {
    label: 'Featured',
    description: 'A large hero game, with the next games as tiles beside it.',
  },
  TRENDING: {
    label: 'Trending',
    description: 'The games played most in the last days, with a few large tiles.',
  },
  NEW: { label: 'New games', description: 'The games published most recently.' },
  MOST_PLAYED: { label: 'Most played', description: 'The games played most of all time.' },
  RECOMMENDED: {
    label: 'Recommended',
    description: 'Well-rated games, mixed from the featured categories.',
  },
  RECENTLY_PLAYED: {
    label: 'Continue playing',
    description: 'Each visitor’s own last played games. Hidden for a visitor who has played none.',
  },
  FAVORITES: {
    label: 'Favorites',
    description: 'Each visitor’s own favorite games. Hidden for a visitor who has none.',
  },
  CATEGORIES: {
    label: 'Popular categories',
    description: 'The featured categories, in the order of the categories screen.',
  },
  CATEGORY: { label: 'Category row', description: 'The most popular games of one category.' },
  COLLECTION: {
    label: 'Collection row',
    description: 'The games of one published collection, in its order.',
  },
  MANUAL: { label: 'Custom list', description: 'Games you choose, in the order you choose.' },
  PROMO_BANNER: {
    label: 'Promotional banner',
    description: 'A coloured banner with a headline and one link.',
  },
  SEO_TEXT: {
    label: 'Intro text',
    description: 'A block of text about the site, for visitors and search engines.',
  },
  AD_SLOT: {
    label: 'Ad space',
    description: 'Space kept for an ad placement. Empty until ads are set up.',
  },
  DEVELOPER_CTA: {
    label: 'For game developers',
    description: 'Invites developers to send their games.',
  },
};

/** "Trending", or the API's own name for a type this panel does not know yet. */
export function sectionTypeLabel(type: HomepageSectionType): string {
  return TYPE_TEXT[type]?.label ?? type;
}

export function sectionTypeDescription(type: HomepageSectionType): string {
  return TYPE_TEXT[type]?.description ?? '';
}

/** "1 game", "12 games", "8 categories". */
function countText(count: number, type: HomepageSectionType): string {
  if (type === 'CATEGORIES') {
    return `${count} ${count === 1 ? 'category' : 'categories'}`;
  }
  return `${count} ${count === 1 ? 'game' : 'games'}`;
}

const LimitSchema = z.object({ limit: z.number().int() });

/**
 * The line under a section's title: its type, where its games come from and how many show.
 * "Trending · automatic · 28 games", "Featured · hand-picked · 1 of 5 games", "Intro text".
 */
export function sectionSummary(
  section: Pick<AdminHomepageSection, 'type' | 'settings' | 'games'>,
  info?: HomepageSectionTypeInfo,
): string {
  const parts = [sectionTypeLabel(section.type)];
  const limit = LimitSchema.safeParse(section.settings);
  if (usesManualGames(section.type, section.settings)) {
    const shown = limit.success ? Math.min(section.games.length, limit.data.limit) : 0;
    parts.push('hand-picked');
    parts.push(
      limit.success
        ? `${shown} of ${countText(limit.data.limit, section.type)}`
        : countText(section.games.length, section.type),
    );
    return parts.join(' · ');
  }
  if (info?.isPerVisitor === true) {
    parts.push('each visitor’s own');
  } else if (info?.allowsManualGames === true) {
    parts.push('automatic');
  }
  if (limit.success) {
    parts.push(
      info?.isPerVisitor === true
        ? `up to ${countText(limit.data.limit, section.type)}`
        : countText(limit.data.limit, section.type),
    );
  }
  return parts.join(' · ');
}

/** The settings schema of each type, read field by field. */
function settingsShape(type: HomepageSectionType): Record<string, z.ZodType> {
  return HOMEPAGE_SECTION_SETTINGS[type].shape;
}

/** The setting names of a type, in the order the form shows them. */
export function settingNames(type: HomepageSectionType): string[] {
  return Object.keys(settingsShape(type));
}

/**
 * The settings a new section of the type starts with: the API's defaults, or, for a type with a field the
 * admin must fill in (the category of a category row), each field's default and blanks for the rest.
 */
export function startingSettings(info: HomepageSectionTypeInfo): Record<string, unknown> {
  if (info.defaultSettings !== null) {
    return { ...info.defaultSettings };
  }
  const settings: Record<string, unknown> = {};
  for (const [name, schema] of Object.entries(settingsShape(info.type))) {
    const fallback = schema.safeParse(undefined);
    if (fallback.success) {
      settings[name] = fallback.data;
    } else {
      settings[name] = name.endsWith('Id') ? null : '';
    }
  }
  return settings;
}

/** A field error as the admin reads it, for the checks the settings schemas word in Zod's own way. */
function readableIssue(issue: z.core.$ZodIssue): string {
  const name = issue.path.at(-1);
  if (issue.code === 'invalid_type' || issue.code === 'invalid_format') {
    if (name === 'categoryId') {
      return 'Choose a category.';
    }
    if (name === 'collectionId') {
      return 'Choose a collection.';
    }
    return issue.input === null || issue.input === undefined ? 'Fill this in.' : issue.message;
  }
  if (issue.code === 'too_big' && issue.origin === 'number') {
    return `Use ${String(issue.maximum)} or less.`;
  }
  if (issue.code === 'too_small' && issue.origin === 'number') {
    return `Use ${String(issue.minimum)} or more.`;
  }
  return issue.message;
}

/**
 * The section form: the create body's fields, with `settings` checked against the chosen type (errors on
 * `settings.<field>`, the paths the API's `400` uses too) and the hand-picked games, which a section
 * showing them must have.
 */
export const SectionFormSchema = z
  .object({
    title: CreateHomepageSectionBodySchema.shape.title,
    type: HomepageSectionTypeSchema,
    isVisible: z.boolean(),
    settings: z.record(z.string(), z.unknown()),
    // Games come from the API (the section, or the picker's search): only their place in the list is new.
    games: z.array(z.custom<AdminCollectionGame>()),
  })
  .superRefine((values, context) => {
    const schema: z.ZodType = HOMEPAGE_SECTION_SETTINGS[values.type];
    const parsed = schema.safeParse(values.settings);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        context.addIssue({
          code: 'custom',
          path: ['settings', ...issue.path],
          message: readableIssue(issue),
        });
      }
    }
    if (usesManualGames(values.type, values.settings) && values.games.length === 0) {
      context.addIssue({ code: 'custom', path: ['games'], message: 'Choose at least one game.' });
    }
  });

export type SectionFormValues = z.input<typeof SectionFormSchema>;
export type SectionFormOutput = z.output<typeof SectionFormSchema>;
