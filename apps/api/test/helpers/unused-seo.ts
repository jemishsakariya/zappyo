/**
 * For tests that build a public service straight, for reads that never give an `seo` block (lists, tiles,
 * related games): it fails loudly if one is asked for after all.
 */
import type { SeoResolver } from '../../src/modules/seo/index.js';

function unused(): Promise<never> {
  return Promise.reject(new Error('This test does not expect an SEO block to be built.'));
}

export const UNUSED_SEO: Pick<SeoResolver, 'forItem' | 'settings'> = {
  forItem: unused,
  settings: unused,
};
