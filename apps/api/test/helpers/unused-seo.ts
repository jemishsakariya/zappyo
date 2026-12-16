/**
 * For tests that build a public service straight, for reads that never give an `seo` block or FAQ groups
 * (lists, tiles, related games): it fails loudly if one is asked for after all.
 */
import type { PublicFaqs } from '../../src/modules/faqs/index.js';
import type { SeoResolver } from '../../src/modules/seo/index.js';

function unused(): Promise<never> {
  return Promise.reject(new Error('This test does not expect an SEO block to be built.'));
}

export const UNUSED_SEO: Pick<SeoResolver, 'forItem' | 'settings'> = {
  forItem: unused,
  settings: unused,
};

/** The same for the FAQ groups of a game or category page. */
export const UNUSED_FAQS: Pick<PublicFaqs, 'forGame' | 'forCategory'> = {
  forGame: unused,
  forCategory: unused,
};
