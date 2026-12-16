import { plainTextOfHtml, type ContentStatus } from '@zappyo/validation';

import { cutDescription } from '@/features/seo';

/** A page's description when the API gives none: the start of its text. */
export function pageTextDescription(contentHtml: string): string {
  return cutDescription(plainTextOfHtml(contentHtml));
}

const STATUS_WORDS: Readonly<Record<ContentStatus, string>> = {
  DRAFT: 'a draft',
  SCHEDULED: 'scheduled',
  PUBLISHED: 'published',
  UNPUBLISHED: 'unpublished',
};

/** The preview banner's sentence: what the admin is looking at and who else can see it. */
export function previewNotice(status: ContentStatus, item: 'page' | 'post' = 'page'): string {
  return status === 'PUBLISHED'
    ? `Preview: this ${item} is published. This is how it looks now.`
    : `Preview: this ${item} is ${STATUS_WORDS[status]}. Visitors cannot see it.`;
}
