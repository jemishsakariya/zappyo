/**
 * Seeds the default homepage: the sections of the prototype's home screen, in its order
 * (kyp/frontend/prototype-reference.md section 2; decision BE-0017). It runs only on an empty homepage, so an
 * admin's changes, deletions included, are never undone by a later seed.
 */
import { HOMEPAGE_SECTION_SETTINGS, type HomepageSectionType } from '@zappyo/validation';

import type { DatabaseClient } from '../client.js';
import { runInTransaction } from '../transaction.js';

interface DefaultSection {
  key: string;
  title: string;
  type: HomepageSectionType;
  settings?: Record<string, unknown>;
}

const INTRO_HTML =
  '<p>Every game here runs in your browser on desktop, tablet and phone. Pick a game, press play, and it ' +
  'loads in seconds. Each title is reviewed by our team before it goes live.</p>';

/** The prototype's home blocks, top to bottom. */
export const DEFAULT_HOMEPAGE_SECTIONS: readonly DefaultSection[] = [
  { key: 'featured', title: 'Featured', type: 'FEATURED' },
  { key: 'continue-playing', title: 'Continue playing', type: 'RECENTLY_PLAYED' },
  { key: 'trending', title: 'Trending now', type: 'TRENDING' },
  { key: 'home-leaderboard', title: 'Advertisement', type: 'AD_SLOT' },
  { key: 'new-this-week', title: 'New this week', type: 'NEW' },
  { key: 'popular-categories', title: 'Popular categories', type: 'CATEGORIES' },
  { key: 'most-played', title: 'Most played', type: 'MOST_PLAYED' },
  {
    key: 'intro',
    title: 'Free online games. No downloads, no installs.',
    type: 'SEO_TEXT',
    settings: { bodyHtml: INTRO_HTML },
  },
  { key: 'developer-cta', title: 'Make games?', type: 'DEVELOPER_CTA' },
];

export interface HomepageSeedReport {
  /** Keys of the sections created; empty when the homepage already had sections. */
  sectionsCreated: string[];
}

export async function seedHomepageSections(database: DatabaseClient): Promise<HomepageSeedReport> {
  return runInTransaction(database, async (transaction) => {
    if ((await transaction.homepageSection.count()) > 0) {
      return { sectionsCreated: [] };
    }
    for (const [index, section] of DEFAULT_HOMEPAGE_SECTIONS.entries()) {
      await transaction.homepageSection.create({
        data: {
          key: section.key,
          title: section.title,
          type: section.type,
          settings: HOMEPAGE_SECTION_SETTINGS[section.type].parse(section.settings ?? {}),
          sortOrder: index,
        },
      });
    }
    return { sectionsCreated: DEFAULT_HOMEPAGE_SECTIONS.map((section) => section.key) };
  });
}
