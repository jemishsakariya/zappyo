/**
 * P7-FE-07: the calculated lists. The test gives six games of its own daily statistics and play counts,
 * runs the worker's real `compute-trending` job once, and checks that `/popular-games`, `/trending-games`
 * and the homepage sections built on those orders follow the numbers, with the `HOT`, `NEW` and `TOP`
 * badges decision 0030 section 4 gives (here the top 2 by trending and the top 3 by popularity).
 *
 * The job scores every public game and the test replaces the homepage, so it runs in "Site-wide Chromium";
 * every game's scores and badges, the homepage and the `analytics` settings are put back afterwards.
 */
import { devices, type Locator, type Page } from '@playwright/test';

import {
  restoreAnalyticsSettings,
  snapshotAnalyticsSettings,
  storeSettings,
  type AnalyticsSettingsSnapshot,
} from '../support/analytics-state';
import { refreshCaches } from '../support/cache-refresh';
import { createCatalog, removeCatalog, type Catalog } from '../support/catalog-state';
import { expect, test } from '../support/csp-test';
import { replaceHomepage, restoreHomepage, type SavedHomepage } from '../support/homepage-state';
import {
  computeScores,
  publishLongAgo,
  restoreRankings,
  seedDailyStatistics,
  setPlayCounts,
  snapshotRankings,
  type RankingsSnapshot,
} from '../support/rankings-state';

/** The games, by their place in the catalogue. */
const COMET = 0;
const LAVA = 1;
const FROST = 2;
const DUNE = 3;
const REEF = 4;
const NOVA = 5;
const TITLES = ['Comet Chase', 'Lava Leap', 'Frost Fort', 'Dune Dash', 'Reef Run', 'Nova Glide'];

/**
 * What `compute-trending` makes of the statistics below (kyp/backend/analytics.md section 8):
 * - trending (last 7 days, minimum 5 visitors): Comet 4,000 today; Lava 3,000 yesterday = 2,121; the rest 0
 *   (Frost and Nova were played earlier, Dune had 3 visitors). `HOT`: Comet, Lava.
 * - popularity (loaded visitors, last 30 days): Frost 5,000, Nova 4,500, Comet 3,000, Lava 2,500, Dune 3,
 *   Reef 0. `TOP`: Frost, Nova, Comet.
 * A card shows `HOT`, then `NEW`, then `TOP`: Nova was published today, so it shows `NEW`.
 */
const STATISTICS = [
  { game: COMET, daysAgo: 0, uniqueVisitors: 4_000, loadedVisitors: 3_000 },
  { game: LAVA, daysAgo: 1, uniqueVisitors: 3_000, loadedVisitors: 2_500 },
  { game: FROST, daysAgo: 20, uniqueVisitors: 5_000, loadedVisitors: 5_000 },
  { game: DUNE, daysAgo: 0, uniqueVisitors: 3, loadedVisitors: 3 },
  { game: NOVA, daysAgo: 10, uniqueVisitors: 4_500, loadedVisitors: 4_500 },
];
const ANALYTICS_SETTINGS = {
  trendingWindowDays: 7,
  trendingHalfLifeDays: 2,
  popularWindowDays: 30,
  minimumVisitors: 5,
  hotBadgeTopCount: 2,
  topBadgeTopCount: 3,
};
/** All-time plays, as the final daily rollups count them. */
const PLAYS = [
  { game: FROST, plays: 9_400_000, shown: '9.4M plays' },
  { game: COMET, plays: 7_200_000, shown: '7.2M plays' },
  { game: NOVA, plays: 5_100_000, shown: '5.1M plays' },
  { game: LAVA, plays: 2_600_000, shown: '2.6M plays' },
  { game: DUNE, plays: 1_300_000, shown: '1.3M plays' },
];

const POPULAR_ORDER = [FROST, NOVA, COMET, LAVA, DUNE, REEF];
const BADGES = new Map([
  [COMET, 'Hot'],
  [LAVA, 'Hot'],
  [FROST, 'Top'],
  [DUNE, null],
  [REEF, null],
  [NOVA, 'New'],
]);
const BADGE_WORDS = /\b(Hot|New|Top)\b/;

let catalog: Catalog | undefined;
let settings: AnalyticsSettingsSnapshot | undefined;
let rankings: RankingsSnapshot | undefined;
let homepage: SavedHomepage | undefined;

function gameAt(index: number): { id: string; slug: string; name: string } {
  const game = catalog?.games[index];
  if (game === undefined) {
    throw new Error('The test games were not made.');
  }
  return game;
}

function titlesOf(indexes: readonly number[]): string[] {
  return indexes.map((index) => gameAt(index).name);
}

/** Our games' titles, in the order the links in `scope` show them. */
async function ourTitlesIn(scope: Locator): Promise<string[]> {
  const ours = new Map(TITLES.map((title, index) => [`/games/${gameAt(index).slug}`, title]));
  const hrefs = await scope
    .locator('a[href^="/games/"]')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));
  return hrefs.flatMap((href) => ours.get(href) ?? []);
}

/** Checks the badge on each of our cards in `scope`: the word it shows, or none. */
async function expectBadges(scope: Locator, games: readonly number[]): Promise<void> {
  for (const index of games) {
    const card = scope.locator(`a[href="/games/${gameAt(index).slug}"]`).first();
    const badge = BADGES.get(index);
    if (badge === null || badge === undefined) {
      await expect(card, TITLES[index]).not.toContainText(BADGE_WORDS);
    } else {
      await expect(card, TITLES[index]).toContainText(badge);
    }
  }
}

/** The first game links of a list page's main content, by title. */
async function firstTitles(page: Page, count: number): Promise<string[]> {
  const links = page.getByRole('main').locator('a[href^="/games/"]');
  await expect(links.first()).toBeVisible();
  const ours = new Map(TITLES.map((title, index) => [`/games/${gameAt(index).slug}`, title]));
  const hrefs = await links.evaluateAll((all) =>
    all.map((link) => link.getAttribute('href') ?? ''),
  );
  return hrefs.slice(0, count).map((href) => ours.get(href) ?? href);
}

test.describe('the calculated lists and badges', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ request }) => {
    test.setTimeout(120_000);
    settings = await snapshotAnalyticsSettings();
    rankings = await snapshotRankings();
    await storeSettings('analytics', ANALYTICS_SETTINGS);
    catalog = await createCatalog({
      categories: [{ name: 'Rankings', hue: 260 }],
      games: TITLES.map((title) => ({ title, categories: [0] })),
    });
    const ids = catalog.games.map((game) => game.id);
    await publishLongAgo(
      ids.filter((_, index) => index !== NOVA),
      30,
    );
    await setPlayCounts(new Map(PLAYS.map(({ game, plays }) => [gameAt(game).id, plays])));
    await seedDailyStatistics(
      STATISTICS.map(({ game, ...day }) => ({ gameId: gameAt(game).id, ...day })),
    );
    homepage = await replaceHomepage([
      {
        key: 'test-trending',
        title: 'Trending now',
        type: 'TRENDING',
        settings: { source: 'AUTOMATIC', limit: 4, chipCount: 0, largeTilePositions: [] },
      },
      {
        key: 'test-most-played',
        title: 'Most played',
        type: 'MOST_PLAYED',
        settings: { source: 'AUTOMATIC', limit: 5 },
      },
      {
        key: 'test-rankings',
        title: 'Rankings picks',
        type: 'CATEGORY',
        settings: { categoryId: catalog.categories[0]?.id, limit: 12 },
      },
    ]);
    await computeScores();
    // The job cleared the API's cached lists; the website's copies are refreshed here, as the worker's
    // `revalidate-web-cache` job would. The new category must be in the cached category tree too.
    await refreshCaches(request, ['games', 'home', 'categories']);
  });

  test.afterAll(async ({ request }) => {
    if (homepage !== undefined) {
      await restoreHomepage(homepage);
    }
    if (catalog !== undefined) {
      // Their statistics go with them (ON DELETE CASCADE).
      await removeCatalog(catalog);
    }
    if (settings !== undefined) {
      await restoreAnalyticsSettings(settings);
    }
    if (rankings !== undefined) {
      await restoreRankings(rankings);
    }
    await refreshCaches(request, ['games', 'home', 'categories']);
  });

  test('/popular-games follows the popularity scores, with the badge each game earned', async ({
    page,
  }) => {
    await page.goto('/popular-games');
    const main = page.getByRole('main');
    // Every other game scores 0 now, so ours lead; Reef Run (0) may be further on.
    expect((await ourTitlesIn(main)).slice(0, 5)).toEqual(titlesOf(POPULAR_ORDER.slice(0, 5)));
    expect(await firstTitles(page, 1)).toEqual(titlesOf([FROST]));
    await expectBadges(main, [FROST, NOVA, COMET, LAVA, DUNE]);
  });

  test('/trending-games puts the trending games first, both with the HOT badge', async ({
    page,
  }) => {
    await page.goto('/trending-games');
    expect(await firstTitles(page, 2)).toEqual(titlesOf([COMET, LAVA]));
    await expectBadges(page.getByRole('main'), [COMET, LAVA]);
  });

  test('the homepage sections follow the same orders and play counts', async ({ page }) => {
    await page.goto('/');

    const trending = page.getByRole('region', { name: 'Trending now' });
    expect((await ourTitlesIn(trending)).slice(0, 2)).toEqual(titlesOf([COMET, LAVA]));
    // The first tile, before any game of another test or of the site.
    await expect(trending.locator('a[href^="/games/"]').first()).toHaveAttribute(
      'href',
      `/games/${gameAt(COMET).slug}`,
    );
    await expectBadges(trending, [COMET, LAVA]);

    const mostPlayed = page.getByRole('region', { name: 'Most played' });
    expect(await ourTitlesIn(mostPlayed)).toEqual(titlesOf(PLAYS.map(({ game }) => game)));
    for (const { game, shown } of PLAYS) {
      await expect(
        mostPlayed.locator(`a[href="/games/${gameAt(game).slug}"]`),
        TITLES[game],
      ).toContainText(shown);
    }

    // A category section lists its games in the Popular order.
    const picks = page.getByRole('region', { name: 'Rankings picks', exact: true });
    expect(await ourTitlesIn(picks)).toEqual(titlesOf(POPULAR_ORDER));
    await expectBadges(picks, POPULAR_ORDER);
  });

  test('a phone shows the same order and badges', async ({ browser }) => {
    const phone = await browser.newContext({ ...devices['Pixel 7'] });
    try {
      const page = await phone.newPage();
      await page.goto('/trending-games');
      expect(await firstTitles(page, 2)).toEqual(titlesOf([COMET, LAVA]));
      await expectBadges(page.getByRole('main'), [COMET, LAVA]);
      await page.goto('/popular-games');
      expect(await firstTitles(page, 1)).toEqual(titlesOf([FROST]));
      await expectBadges(page.getByRole('main'), [FROST, NOVA]);
    } finally {
      await phone.close();
    }
  });
});
