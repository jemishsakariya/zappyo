import {
  CanonicalPathSchema,
  MediaAssetSummarySchema,
  STRUCTURED_DATA_TYPES,
  type AdminSeoMetadata,
  type PermissionKey,
  type SaveSeoMetadataBody,
  type SeoMetadataTarget,
  type StructuredDataType,
} from '@zappyo/validation';
import { z } from 'zod';

/*
 * The SEO card's form (P4-AD-01): the overrides of one page, its index switch and, for a game, its social
 * image, saved through `PUT /seo/metadata/:type/:id` (decision 0025 point 2). An empty text box means
 * "use the default": the hint under it says which.
 */

/** Search results show about this many characters of a title (the API's `TITLE_TOO_LONG`). */
export const TITLE_ADVISED_LENGTH = 60;
/** Descriptions are cut near this length (the API's `DESCRIPTION_TOO_LONG`). */
export const DESCRIPTION_ADVISED_LENGTH = 155;

/**
 * The permission that lets an admin save each kind of page's SEO fields besides `seo.manage` (decision
 * 0025 point 2; the API checks the same list). Fixed pages need `seo.manage`.
 */
export const SEO_ITEM_PERMISSIONS: Readonly<Record<SeoMetadataTarget, PermissionKey | null>> = {
  game: 'games.edit',
  category: 'categories.manage',
  tag: 'tags.manage',
  collection: 'collections.manage',
  page: 'pages.manage',
  'blog-post': 'blog.manage',
  'static-route': null,
};

/** The permissions any one of which saves this kind of page's SEO fields. */
export function seoSavePermissions(target: SeoMetadataTarget): PermissionKey[] {
  const own = SEO_ITEM_PERMISSIONS[target];
  return own === null ? ['seo.manage'] : ['seo.manage', own];
}

/**
 * The structured data each kind of page can carry (kyp/frontend/seo.md section 7): only those are offered
 * as switches. Every type is on unless the admin turns it off.
 */
export const STRUCTURED_DATA_BY_TARGET: Readonly<
  Record<SeoMetadataTarget, readonly StructuredDataType[]>
> = {
  game: ['VideoGame', 'AggregateRating', 'FAQPage', 'BreadcrumbList'],
  category: ['FAQPage', 'BreadcrumbList'],
  tag: ['BreadcrumbList'],
  collection: ['BreadcrumbList'],
  page: ['BreadcrumbList'],
  'blog-post': ['BlogPosting', 'BreadcrumbList'],
  'static-route': ['FAQPage', 'BreadcrumbList'],
};

/** What each switch says: "Game details (VideoGame)". */
export const STRUCTURED_DATA_LABELS: Readonly<Record<StructuredDataType, string>> = {
  VideoGame: 'Game details',
  AggregateRating: 'Players’ rating',
  FAQPage: 'Questions and answers',
  BreadcrumbList: 'Breadcrumb trail',
  BlogPosting: 'Article details',
};

const OverrideText = (max: number) => z.string().trim().max(max, `Use at most ${max} characters.`);

const CanonicalField = z
  .string()
  .trim()
  .refine((value) => value === '' || CanonicalPathSchema.safeParse(value).success, {
    message: 'Use a path on this site that starts with /, such as /games/my-game.',
  });

const ChosenImage = MediaAssetSummarySchema.nullable();

/** The card's fields: text boxes hold `''` for "use the default". */
export const SeoFieldsFormSchema = z.object({
  metaTitle: OverrideText(200),
  metaDescription: OverrideText(500),
  canonicalPath: CanonicalField,
  ogTitle: OverrideText(200),
  ogDescription: OverrideText(500),
  ogImage: ChosenImage,
  socialImage: ChosenImage,
  isIndexable: z.boolean(),
  /** One switch per structured-data type: on means "add it to the page". */
  structuredData: z.object({
    VideoGame: z.boolean(),
    AggregateRating: z.boolean(),
    FAQPage: z.boolean(),
    BreadcrumbList: z.boolean(),
    BlogPosting: z.boolean(),
  } satisfies Record<StructuredDataType, z.ZodBoolean>),
});

export type SeoFieldsValues = z.input<typeof SeoFieldsFormSchema>;
export type SeoFieldsOutput = z.output<typeof SeoFieldsFormSchema>;

/** The form's values from what the API gave: `null` text becomes an empty box. */
export function seoValuesOf(metadata: AdminSeoMetadata): SeoFieldsValues {
  const disabled = new Set(metadata.structuredData.disabledTypes);
  return {
    metaTitle: metadata.metaTitle ?? '',
    metaDescription: metadata.metaDescription ?? '',
    canonicalPath: metadata.canonicalPath ?? '',
    ogTitle: metadata.ogTitle ?? '',
    ogDescription: metadata.ogDescription ?? '',
    ogImage: metadata.ogImage,
    socialImage: metadata.socialImage,
    // Fixed pages have no switch of their own: they are always indexable.
    isIndexable: metadata.isIndexable ?? true,
    structuredData: {
      VideoGame: !disabled.has('VideoGame'),
      AggregateRating: !disabled.has('AggregateRating'),
      FAQPage: !disabled.has('FAQPage'),
      BreadcrumbList: !disabled.has('BreadcrumbList'),
      BlogPosting: !disabled.has('BlogPosting'),
    },
  };
}

function textOrNull(value: string): string | null {
  return value === '' ? null : value;
}

/**
 * The save body. Only the switches this kind of page offers can turn a type off; the index switch goes
 * for items (not fixed pages) and the social image for games only, as the API refuses them elsewhere.
 */
export function seoBodyOf(
  target: SeoMetadataTarget,
  values: SeoFieldsOutput,
  updatedAt: string | null,
): SaveSeoMetadataBody {
  const offered = STRUCTURED_DATA_BY_TARGET[target];
  return {
    metaTitle: textOrNull(values.metaTitle),
    metaDescription: textOrNull(values.metaDescription),
    canonicalPath: textOrNull(values.canonicalPath),
    ogTitle: textOrNull(values.ogTitle),
    ogDescription: textOrNull(values.ogDescription),
    ogImageMediaId: values.ogImage?.id ?? null,
    structuredData: {
      disabledTypes: STRUCTURED_DATA_TYPES.filter(
        (type) => offered.includes(type) && !values.structuredData[type],
      ),
    },
    ...(target === 'static-route' ? {} : { isIndexable: values.isIndexable }),
    ...(target === 'game' ? { socialImageMediaId: values.socialImage?.id ?? null } : {}),
    updatedAt,
  };
}

/** What the search preview shows: the typed value, else the default the page gets. */
export type SearchPreviewValues = { title: string; path: string; description: string };

export function searchPreviewOf(
  values: Pick<SeoFieldsValues, 'metaTitle' | 'metaDescription' | 'canonicalPath'>,
  defaults: AdminSeoMetadata['defaults'],
): SearchPreviewValues {
  const typed = (value: string | undefined): string => value?.trim() ?? '';
  return {
    title: typed(values.metaTitle) === '' ? defaults.title : typed(values.metaTitle),
    path: typed(values.canonicalPath) === '' ? defaults.canonicalPath : typed(values.canonicalPath),
    description:
      typed(values.metaDescription) === '' ? defaults.description : typed(values.metaDescription),
  };
}

/** A text as a search result shows it: cut at `max` characters with "…". */
export function cutForPreview(text: string, max: number): string {
  const folded = text.replace(/\s+/g, ' ').trim();
  return folded.length <= max ? folded : `${folded.slice(0, max - 1).trimEnd()}…`;
}
