import type { PublicHomepageSection } from '@zappyo/validation';
import { describe, expect, it } from 'vitest';

import { largeTileIndexes, toHomepageBlocks } from './homepage-blocks';

const INTRO: PublicHomepageSection = {
  key: 'intro',
  title: 'About',
  type: 'SEO_TEXT',
  bodyHtml: '<p>Hi</p>',
};
const DEVELOPER: PublicHomepageSection = {
  key: 'dev',
  title: 'Make games?',
  type: 'DEVELOPER_CTA',
  heading: 'Make games?',
  text: 'Send us yours.',
  linkLabel: 'Submit your game',
};
const NEW: PublicHomepageSection = { key: 'new', title: 'New this week', type: 'NEW', games: [] };

describe('toHomepageBlocks', () => {
  it('keeps the order, one block per section', () => {
    expect(toHomepageBlocks([NEW, INTRO]).map((block) => block.kind)).toEqual([
      'section',
      'section',
    ]);
  });

  it('puts an intro and the developer block right after it in one panel', () => {
    const blocks = toHomepageBlocks([NEW, INTRO, DEVELOPER]);
    expect(blocks).toHaveLength(2);
    expect(blocks[1]).toEqual({ kind: 'intro', intro: INTRO, developer: DEVELOPER });
  });

  it('keeps them apart when something sits between them', () => {
    expect(toHomepageBlocks([INTRO, NEW, DEVELOPER])).toHaveLength(3);
  });
});

describe('largeTileIndexes', () => {
  it('turns the API positions (from 1) into grid indexes (from 0)', () => {
    expect(largeTileIndexes([1, 10])).toEqual([0, 9]);
  });
});
