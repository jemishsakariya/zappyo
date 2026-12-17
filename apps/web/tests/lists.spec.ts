/**
 * P3-FE-07: `/games`, `/new-games`, `/popular-games` and `/trending-games`. Other tests' games share these
 * lists, so the tests make 26 games of their own (and a draft and a hidden one), walk every page of each
 * list with its "Next" link, and check where their own games are: all there once, in the list's order,
 * and never the draft or hidden game.
 */
import { type Page } from '@playwright/test';

import { refreshCaches } from './support/cache-refresh';
import { createCatalog, removeCatalog, type Catalog } from './support/catalog-state';
import { expect, test } from './support/csp-test';

/** The one project these tests run in: they share the games they make. */
const ONLY_PROJECT = 'Desktop Chromium';

/** No list in the tests is longer than this many pages. */
const MAX_PAGES = 30;

const PUBLISHED_COUNT = 26;

let catalog: Catalog | undefined;

/** Our published games' names in "Popular" order; "Newest" is the other way round. */
function popularOrder(): string[] {
  return (catalog?.games ?? []).slice(0, PUBLISHED_COUNT).map((game) => game.name);
}

/** Our games' names in the order a list shows them, from every page, following "Next". */
async function ourGamesInList(page: Page, path: string): Promise<string[]> {
  const ours = new Map((catalog?.games ?? []).map((game) => [`/games/${game.slug}`, game.name]));
  const seen: string[] = [];
  await page.goto(path);
  for (let pageNumber = 1; pageNumber <= MAX_PAGES; pageNumber += 1) {
    const hrefs = await page
      .getByRole('main')
      .locator('a[href^="/games/"]')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));
    seen.push(...hrefs.flatMap((href) => ours.get(href) ?? []));
    const next = page.locator('main a[rel="next"]');
    if ((await next.count()) === 0) {
      return seen;
    }
    await next.click();
    await expect(page).toHaveURL(new RegExp(`[?&]page=${String(pageNumber + 1)}`));
  }
  throw new Error(`${path} has more than ${String(MAX_PAGES)} pages.`);
}

test.describe('the fixed game lists', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ request }, testInfo) => {
    // Skipping here, before anything is written, also keeps the other projects' hooks from running.
    test.skip(testInfo.project.name !== ONLY_PROJECT, `${ONLY_PROJECT} only.`);
    catalog = await createCatalog({
      categories: [{ name: 'Lists', hue: 200 }],
      games: [
        ...Array.from({ length: PUBLISHED_COUNT }, (_, index) => ({
          title: `List Game ${String(index + 1).padStart(2, '0')}`,
          categories: [0],
        })),
        { title: 'Draft Game', categories: [0], status: 'DRAFT' as const },
        { title: 'Hidden Game', categories: [0], status: 'HIDDEN' as const },
      ],
    });
    // The lists may be cached from earlier runs; the API's refresh job does this after a publish.
    await refreshCaches(request, ['games']);
  });

  test.afterAll(async ({ request }) => {
    if (catalog !== undefined) {
      await removeCatalog(catalog);
      await refreshCaches(request, ['games']);
    }
  });

  const LISTS = [
    { path: '/games', title: 'All Games', order: 'popular' },
    { path: '/new-games', title: 'New Games', order: 'new' },
    { path: '/popular-games', title: 'Popular Games', order: 'popular' },
    { path: '/trending-games', title: 'Trending Games', order: 'popular' },
  ] as const;

  for (const list of LISTS) {
    test(`${list.path} lists every published game once, in its order, over its pages`, async ({
      page,
    }) => {
      await page.goto(list.path);
      await expect(page.getByRole('heading', { level: 1, name: list.title })).toBeVisible();
      const expected = list.order === 'new' ? popularOrder().reverse() : popularOrder();
      // More than one page: our 26 games alone need two.
      expect(await ourGamesInList(page, list.path)).toEqual(expected);
    });
  }

  test('only /games has the sort switch, and its "Newest" sort reverses the order', async ({
    page,
  }) => {
    await page.goto('/new-games');
    await expect(page.getByRole('navigation', { name: 'Sort games' })).toHaveCount(0);
    await page.goto('/games');
    await page
      .getByRole('navigation', { name: 'Sort games' })
      .getByRole('link', { name: 'Newest' })
      .click();
    await expect(page).toHaveURL('/games?sort=new');
    expect(await ourGamesInList(page, '/games?sort=new')).toEqual(popularOrder().reverse());
  });

  test('a page past the last is a 404', async ({ page }) => {
    const answer = await page.goto(`/new-games?page=${String(MAX_PAGES * 10)}`);
    expect(answer?.status()).toBe(404);
  });
});
