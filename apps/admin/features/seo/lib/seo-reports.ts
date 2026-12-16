import type {
  SeoEntityType,
  SeoMetadataField,
  SeoReportItem,
  SeoReportProblem,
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
