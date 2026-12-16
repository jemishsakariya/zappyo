import {
  FAQ_ANSWER_FIELD_PREFIX,
  type SeoEntityType,
  type SeoMetadataField,
  type SeoReportItem,
  type SeoReportProblem,
} from '@zappyo/validation';

import { routes } from '@/lib/routes';

/*
 * The words and links of the SEO reports (P4-AD-06, P4-AD-07): what kind of item a row is about, what is
 * wrong, and the editor where it is fixed.
 */

export const ENTITY_TYPE_LABELS: Readonly<Record<SeoEntityType, string>> = {
  GAME: 'Game',
  CATEGORY: 'Category',
  TAG: 'Tag',
  COLLECTION: 'Collection',
  CONTENT_PAGE: 'Page',
  BLOG_POST: 'Blog post',
  STATIC_ROUTE: 'Fixed page',
};

/** The item types that have SEO fields of their own, for the missing-metadata filter. */
export const METADATA_ENTITY_TYPES = [
  'GAME',
  'CATEGORY',
  'TAG',
  'COLLECTION',
  'CONTENT_PAGE',
  'BLOG_POST',
] as const satisfies readonly SeoEntityType[];

const FIELD_NAMES: Readonly<Record<SeoMetadataField, string>> = {
  title: 'Meta title',
  description: 'Meta description',
  socialImage: 'Image when shared',
};

function isMetadataField(field: string): field is SeoMetadataField {
  return field in FIELD_NAMES;
}

/** "Meta title longer than 60 characters", "No meta description", "No image when shared". */
export function metadataProblemText(field: string, problem: SeoReportProblem): string {
  if (!isMetadataField(field)) {
    return field;
  }
  if (problem === 'TOO_LONG') {
    return field === 'title'
      ? 'Meta title longer than 60 characters'
      : `${FIELD_NAMES[field]} longer than 155 characters`;
  }
  return `No ${FIELD_NAMES[field].toLowerCase()}`;
}

/**
 * Where a row's item is fixed: a game's SEO tab, the category, collection, page or post editor, or the
 * tags screen with the tag's dialog open. `null` for a fixed page (FAQs come with P4-AD-14) and for an
 * item that is gone.
 */
export function editorLinkOf(
  row: Pick<SeoReportItem, 'entityType' | 'entityId' | 'name'>,
): string | null {
  if (row.name === null) {
    return null;
  }
  switch (row.entityType) {
    case 'GAME':
      return routes.gameTab(row.entityId, 'seo');
    case 'CATEGORY':
      return routes.category(row.entityId);
    case 'TAG':
      return routes.editTag(row.entityId);
    case 'COLLECTION':
      return routes.collection(row.entityId);
    case 'CONTENT_PAGE':
      return routes.page(row.entityId);
    case 'BLOG_POST':
      return routes.blogPost(row.entityId);
    case 'STATIC_ROUTE':
      return null;
  }
}

/**
 * The broken-links report's item types: a link in a site or developer FAQ answer belongs to its FAQ group
 * (`STATIC_ROUTE` with the group's id).
 */
export const LINK_SOURCE_TYPE_LABELS: Readonly<Record<SeoEntityType, string>> = {
  ...ENTITY_TYPE_LABELS,
  STATIC_ROUTE: 'FAQ group',
};

/** The item types whose content can hold a link, for the broken-links filter. */
export const LINK_SOURCE_TYPES = [
  'GAME',
  'CATEGORY',
  'COLLECTION',
  'CONTENT_PAGE',
  'BLOG_POST',
  'STATIC_ROUTE',
] as const satisfies readonly SeoEntityType[];

/** Why a link is broken, by `problem`. */
export const BROKEN_LINK_REASONS = {
  NOT_FOUND: 'Page not found',
  UNPUBLISHED: 'Page not public',
} as const satisfies Partial<Record<SeoReportProblem, string>>;

/** The words for a broken link's reason. */
export function brokenLinkReasonText(problem: SeoReportProblem): string {
  return problem === 'NOT_FOUND' || problem === 'UNPUBLISHED'
    ? BROKEN_LINK_REASONS[problem]
    : problem;
}

const HTML_FIELD_NAMES: Readonly<Record<string, string>> = {
  longDescriptionHtml: 'Long description',
  howToPlayHtml: 'How to play',
  featuresHtml: 'Features',
  tipsHtml: 'Tips and tricks',
  additionalContentHtml: 'More about the game',
  descriptionHtml: 'Description',
  contentHtml: 'Content',
};

function isFaqAnswer(field: string): boolean {
  return field.startsWith(FAQ_ANSWER_FIELD_PREFIX);
}

/** Where in the item the link is: "How to play", "Description", "An FAQ answer". */
export function linkFieldText(field: string): string {
  if (isFaqAnswer(field)) {
    return 'An FAQ answer';
  }
  return HTML_FIELD_NAMES[field] ?? field;
}

/**
 * Where a broken link is fixed: the game tab, editor or FAQ screen that holds the text with the link.
 * `null` once the item is gone.
 */
export function linkSourceEditorOf(
  row: Pick<SeoReportItem, 'entityType' | 'entityId' | 'name' | 'field'>,
): string | null {
  if (row.name === null) {
    return null;
  }
  if (row.entityType === 'GAME') {
    // The long description is on the Basic tab; the other texts and the game's FAQs on Content.
    return routes.gameTab(row.entityId, row.field === 'longDescriptionHtml' ? 'basic' : 'content');
  }
  if (row.entityType === 'STATIC_ROUTE') {
    return isFaqAnswer(row.field) ? routes.faqs() : null;
  }
  return editorLinkOf(row);
}
