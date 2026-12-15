import type { PublicHomepageSection } from '@zappyo/validation';

type SectionOf<Type extends PublicHomepageSection['type']> = Extract<
  PublicHomepageSection,
  { type: Type }
>;

/**
 * What the homepage draws, in order: one block per section, except that an intro text directly followed by
 * the developer call-to-action share one panel, as in the prototype ("Free online games…" beside "Make
 * games?").
 */
export type HomepageBlock =
  | { kind: 'section'; section: PublicHomepageSection }
  | { kind: 'intro'; intro: SectionOf<'SEO_TEXT'>; developer: SectionOf<'DEVELOPER_CTA'> };

export function toHomepageBlocks(sections: readonly PublicHomepageSection[]): HomepageBlock[] {
  const blocks: HomepageBlock[] = [];
  for (let index = 0; index < sections.length; index += 1) {
    const section = sections[index];
    const next = sections[index + 1];
    if (section === undefined) {
      continue;
    }
    if (section.type === 'SEO_TEXT' && next?.type === 'DEVELOPER_CTA') {
      blocks.push({ kind: 'intro', intro: section, developer: next });
      index += 1;
    } else {
      blocks.push({ kind: 'section', section });
    }
  }
  return blocks;
}

/** The API counts large tile positions from 1; the tile grid counts from 0. */
export function largeTileIndexes(positions: readonly number[]): number[] {
  return positions.map((position) => position - 1);
}
