import type { PublicFaqGroup, PublicSeo } from '@zappyo/validation';
import sanitizeHtml from 'sanitize-html';

import { isStructuredDataOn } from './structured-data-switches';
import type { JsonLdNode } from './types';

/** The markup search engines accept inside an FAQ answer; everything else is reduced to its text. */
const ANSWER_TAGS = [
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'br',
  'ol',
  'ul',
  'li',
  'a',
  'p',
  'b',
  'strong',
  'i',
  'em',
];

/** An answer as the page shows it, with only the markup search engines read. */
export function faqAnswerText(answerHtml: string): string {
  return sanitizeHtml(answerHtml, {
    allowedTags: ANSWER_TAGS,
    allowedAttributes: { a: ['href'] },
  }).trim();
}

/**
 * An `FAQPage` with exactly the questions and answers the page shows, in the same order. `null` when the
 * page shows none or an admin turned the type off.
 */
export function faqPageJsonLd(
  groups: readonly PublicFaqGroup[],
  seo: PublicSeo | null,
): JsonLdNode | null {
  const questions = groups.flatMap((group) => group.faqs);
  if (questions.length === 0 || !isStructuredDataOn(seo, 'FAQPage')) {
    return null;
  }
  return {
    '@type': 'FAQPage',
    mainEntity: questions.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: { '@type': 'Answer', text: faqAnswerText(faq.answerHtml) },
    })),
  };
}
