/**
 * The SEO rules (kyp/frontend/seo.md sections 2 and 6, decision 0025): how one page's final values are made
 * from its overrides, its own content and the `seo` settings. Pure functions, so every rule has a unit test.
 *
 * For each field the first value that exists wins: the admin's override, then the page's own content, then
 * the site default.
 */
import {
  fillTitleTemplate,
  type PublicSeo,
  type SeoSettings,
  type SeoTitleTemplateKey,
  type SeoWarning,
  type StructuredDataType,
} from '@zappyo/validation';

/** Descriptions are cut near this length, at a word (seo.md section 2). */
export const DESCRIPTION_MAX_LENGTH = 155;
/** Titles longer than this are cut off in search results. */
export const TITLE_ADVISED_MAX_LENGTH = 60;
/** Descriptions shorter than this give search engines little to show. */
export const DESCRIPTION_ADVISED_MIN_LENGTH = 50;

const ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  '#39': "'",
  nbsp: ' ',
};

/** The visible text of sanitised HTML, with its spaces folded. */
export function plainTextOf(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_whole, name: string) => ENTITIES[name] ?? ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The text cut cleanly at a word near `max` characters, with an ellipsis when it was cut. */
export function cutDescription(text: string, max = DESCRIPTION_MAX_LENGTH): string {
  const folded = text.replace(/\s+/g, ' ').trim();
  if (folded.length <= max) {
    return folded;
  }
  const cut = folded.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  const atWord = lastSpace > max / 2 ? cut.slice(0, lastSpace) : cut;
  return `${atWord.replace(/[\s,;:.–—-]+$/, '')}…`;
}

/** The text values an admin may set for one page; `null` falls back. */
export interface SeoOverrides {
  metaTitle: string | null;
  metaDescription: string | null;
  canonicalPath: string | null;
  ogTitle: string | null;
  ogDescription: string | null;
  /** The override image's URL, or `null`. */
  ogImageUrl: string | null;
  disabledStructuredData: readonly StructuredDataType[];
}

/** What a page brings of its own. */
export interface SeoSubject {
  template: SeoTitleTemplateKey;
  /** The item's title or name, for `{title}`. */
  title: string;
  /** Its own description (plain text); empty when it has none. */
  description: string;
  path: string;
  isIndexable: boolean;
  /** Its own image for sharing (a game's social or featured image, a category banner), or `null`. */
  imageUrl: string | null;
}

export interface SeoSite {
  siteName: string;
  tagline: string;
  settings: Pick<SeoSettings, 'titleTemplates' | 'defaultDescription'>;
  defaultSocialImageUrl: string | null;
}

function nonEmpty(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
}

/** The page's own description, else the site default, else the tagline: before cutting. */
function descriptionSource(subject: SeoSubject, overrides: SeoOverrides | null, site: SeoSite) {
  return (
    nonEmpty(overrides?.metaDescription) ??
    nonEmpty(subject.description) ??
    nonEmpty(site.settings.defaultDescription) ??
    site.tagline.trim()
  );
}

/** The final values of one page. */
export function buildPublicSeo(
  subject: SeoSubject,
  overrides: SeoOverrides | null,
  site: SeoSite,
): PublicSeo {
  const title =
    nonEmpty(overrides?.metaTitle) ??
    fillTitleTemplate(site.settings.titleTemplates[subject.template], {
      title: subject.title,
      siteName: site.siteName,
      tagline: site.tagline,
    });
  const description = cutDescription(descriptionSource(subject, overrides, site));
  return {
    title,
    description,
    canonicalPath: nonEmpty(overrides?.canonicalPath) ?? subject.path,
    isIndexable: subject.isIndexable,
    ogTitle: nonEmpty(overrides?.ogTitle) ?? title,
    ogDescription: cutDescription(nonEmpty(overrides?.ogDescription) ?? description),
    ogImageUrl: overrides?.ogImageUrl ?? subject.imageUrl ?? site.defaultSocialImageUrl,
    disabledStructuredData: [...(overrides?.disabledStructuredData ?? [])],
  };
}

/** Advice for the admin form: never a reason to refuse a save. */
export function seoWarnings(
  subject: SeoSubject,
  overrides: SeoOverrides | null,
  site: SeoSite,
): SeoWarning[] {
  const seo = buildPublicSeo(subject, overrides, site);
  const description = descriptionSource(subject, overrides, site);
  const warnings: SeoWarning[] = [];
  if (seo.title.length > TITLE_ADVISED_MAX_LENGTH) {
    warnings.push({
      code: 'TITLE_TOO_LONG',
      message: `The title has ${seo.title.length} characters; search results show about ${TITLE_ADVISED_MAX_LENGTH}.`,
    });
  }
  if (description.length > DESCRIPTION_MAX_LENGTH) {
    warnings.push({
      code: 'DESCRIPTION_TOO_LONG',
      message: `The description has ${description.length} characters; it is cut near ${DESCRIPTION_MAX_LENGTH}.`,
    });
  } else if (description.length < DESCRIPTION_ADVISED_MIN_LENGTH) {
    warnings.push({
      code: 'DESCRIPTION_TOO_SHORT',
      message: `The description has ${description.length} characters; aim for at least ${DESCRIPTION_ADVISED_MIN_LENGTH}.`,
    });
  }
  return warnings;
}

/**
 * A category page is indexed when it is visible, its switch is on and it has the minimum number of public
 * games (seo.md section 6).
 */
export function isCategoryIndexable(
  category: { isVisible: boolean; isIndexable: boolean; gamesCount: number },
  settings: Pick<SeoSettings, 'categoryMinGamesToIndex'>,
): boolean {
  return (
    category.isVisible &&
    category.isIndexable &&
    category.gamesCount >= settings.categoryMinGamesToIndex
  );
}

/** A tag page: the same rule with the tag minimum. */
export function isTagIndexable(
  tag: { isVisible: boolean; isIndexable: boolean; gamesCount: number },
  settings: Pick<SeoSettings, 'tagMinGamesToIndex'>,
): boolean {
  return tag.isVisible && tag.isIndexable && tag.gamesCount >= settings.tagMinGamesToIndex;
}
