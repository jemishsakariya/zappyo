/**
 * P3-FE-08: tag and collection pages, on tags, collections and games the tests make (fixed names, random
 * slugs) and delete at the end.
 */
import { type Page } from '@playwright/test';

import { createCatalog, removeCatalog, type Catalog } from './support/catalog-state';
import { expect, test } from './support/csp-test';

/** The one project these tests run in: they share the data they make. */
const ONLY_PROJECT = 'Desktop Chromium';

let catalog: Catalog | undefined;

const TITLES = ['Ice Breaker', 'Lava Leap', 'Wind Rider', 'Rock Roller', 'Tide Turner'] as const;

function slugOf(list: 'tags' | 'collections', index: number): string {
  const slug = catalog?.[list][index]?.slug;
  if (slug === undefined) {
    throw new Error('The test data was not made.');
  }
  return slug;
}

/** The titles of the games listed, read from their links, in page order. */
async function gameTitles(page: Page): Promise<string[]> {
  const hrefs = await page
    .getByRole('main')
    .locator('a[href^="/games/"]')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));
  return hrefs.map(
    (href) => catalog?.games.find((game) => href === `/games/${game.slug}`)?.name ?? href,
  );
}

test.describe('the tag and collection pages', () => {
  test.describe.configure({ mode: 'serial' });

  // eslint-disable-next-line no-empty-pattern -- Playwright gives testInfo only after the fixtures argument
  test.beforeAll(async ({}, testInfo) => {
    // Skipping here, before anything is written, also keeps the other projects' hooks from running.
    test.skip(testInfo.project.name !== ONLY_PROJECT, `${ONLY_PROJECT} only.`);
    catalog = await createCatalog({
      categories: [{ name: 'Elements', hue: 160 }],
      tags: [{ name: 'Elemental' }, { name: 'Unused' }],
      games: [
        ...TITLES.map((title, index) => ({
          title,
          categories: [0],
          tags: index === 4 ? [] : [0],
        })),
        { title: 'Draft Storm', categories: [0], tags: [0], status: 'DRAFT' as const },
      ],
      collections: [
        {
          title: 'Element Picks',
          descriptionHtml: '<p>Five games about the elements, in our order.</p>',
          // Not the games' own order: the page must keep this one.
          games: [3, 0, 4, 1, 5],
        },
        { title: 'Unpublished Picks', status: 'DRAFT', games: [0] },
      ],
    });
  });

  test.afterAll(async () => {
    if (catalog !== undefined) {
      await removeCatalog(catalog);
    }
  });

  test('a tag page lists the published games with the tag', async ({ page }) => {
    await page.goto(`/tag/${slugOf('tags', 0)}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Elemental Games' })).toBeVisible();
    expect(await gameTitles(page)).toEqual([
      'Ice Breaker',
      'Lava Leap',
      'Wind Rider',
      'Rock Roller',
    ]);
    await page
      .getByRole('navigation', { name: 'Sort games' })
      .getByRole('link', { name: 'Newest' })
      .click();
    await expect(page).toHaveURL(`/tag/${slugOf('tags', 0)}?sort=new`);
    await expect
      .poll(() => gameTitles(page))
      .toEqual(['Rock Roller', 'Wind Rider', 'Lava Leap', 'Ice Breaker']);
  });

  test('a tag without games shows the empty state', async ({ page }) => {
    await page.goto(`/tag/${slugOf('tags', 1)}`);
    await expect(page.getByText('No games with this tag yet')).toBeVisible();
    expect(await gameTitles(page)).toEqual([]);
  });

  test('a collection keeps the configured order, without a sort switch', async ({ page }) => {
    await page.goto(`/collection/${slugOf('collections', 0)}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Element Picks' })).toBeVisible();
    // The draft game in the collection is left out.
    expect(await gameTitles(page)).toEqual([
      'Rock Roller',
      'Ice Breaker',
      'Tide Turner',
      'Lava Leap',
    ]);
    await expect(page.getByRole('navigation', { name: 'Sort games' })).toHaveCount(0);
    await expect(
      page.getByRole('heading', { level: 2, name: 'About this collection' }),
    ).toBeVisible();
  });

  test('unknown tags and collections, and draft collections, are 404', async ({ page }) => {
    const suffix = catalog?.suffix ?? '';
    for (const path of [
      `/tag/no-such-tag-${suffix}`,
      `/collection/no-such-collection-${suffix}`,
      `/collection/${slugOf('collections', 1)}`,
      `/collection/${slugOf('collections', 0)}?page=2`,
    ]) {
      const answer = await page.goto(path);
      expect(answer?.status(), path).toBe(404);
    }
  });
});
