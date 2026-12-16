/**
 * The missing-metadata rules (P4-BE-05), pure so each has a unit test. A public, indexable page is reported
 * when search results or shares would show it badly:
 *
 * - `title` `TOO_LONG`: its final title (the override, else the filled template) is longer than search
 *   results show (`TITLE_ADVISED_MAX_LENGTH`). A title is never missing: the template always has the name.
 * - `description` `MISSING`: no override and nothing of its own to describe it (the site default is not a
 *   description of this page). Categories and tags always have their generated sentence.
 *   `TOO_LONG`: the override is longer than `DESCRIPTION_MAX_LENGTH`, so it is cut in results.
 * - `socialImage` `MISSING`: no override image, no image of its own and no site default.
 */
import {
  fillTitleTemplate,
  type SeoMetadataField,
  type SeoReportProblem,
} from '@zappyo/validation';

import {
  DESCRIPTION_MAX_LENGTH,
  TITLE_ADVISED_MAX_LENGTH,
  type SeoSite,
  type SeoSubject,
} from './seo.rules.js';

/** What the report needs of a page's override row. */
export interface ReportOverrides {
  metaTitle: string | null;
  metaDescription: string | null;
  /** Whether its override image is processed and not deleted. */
  hasImage: boolean;
}

export interface MetadataCandidate {
  subject: Pick<SeoSubject, 'template' | 'title' | 'description'>;
  overrides: ReportOverrides | null;
  /** Whether the page has a sharing image of its own (a game's images, a banner, a cover). */
  hasOwnImage: boolean;
}

export interface MetadataProblem {
  field: SeoMetadataField;
  problem: Extract<SeoReportProblem, 'MISSING' | 'TOO_LONG'>;
}

function filled(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
}

export function metadataProblemsOf(
  { subject, overrides, hasOwnImage }: MetadataCandidate,
  site: Pick<SeoSite, 'siteName' | 'tagline' | 'settings' | 'defaultSocialImageUrl'>,
): MetadataProblem[] {
  const problems: MetadataProblem[] = [];
  const title =
    filled(overrides?.metaTitle) ??
    fillTitleTemplate(site.settings.titleTemplates[subject.template], {
      title: subject.title,
      siteName: site.siteName,
      tagline: site.tagline,
    });
  if (title.length > TITLE_ADVISED_MAX_LENGTH) {
    problems.push({ field: 'title', problem: 'TOO_LONG' });
  }
  const description = filled(overrides?.metaDescription);
  if (description !== null && description.length > DESCRIPTION_MAX_LENGTH) {
    problems.push({ field: 'description', problem: 'TOO_LONG' });
  } else if (description === null && filled(subject.description) === null) {
    problems.push({ field: 'description', problem: 'MISSING' });
  }
  if (!(overrides?.hasImage ?? false) && !hasOwnImage && site.defaultSocialImageUrl === null) {
    problems.push({ field: 'socialImage', problem: 'MISSING' });
  }
  return problems;
}
