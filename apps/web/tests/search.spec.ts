/**
 * P3-FE-09: search. The tests make games with a made-up word in their titles (and a draft one) and delete
 * them at the end; search results are never cached, so nothing needs refreshing.
 */

import { createCatalog, removeCatalog, type Catalog } from './support/catalog-state';
import { expect, test } from './support/csp-test';

/** The one project these tests run in: they share the games they make. */
const ONLY_PROJECT = 'Desktop Chromium';

/** A word no other game has. */
const WORD = 'Zorbleflax';

let catalog: Catalog | undefined;

test.describe('search', () => {
  test.describe.configure({ mode: 'serial' });

  // eslint-disable-next-line no-empty-pattern -- Playwright gives testInfo only after the fixtures argument
  test.beforeAll(async ({}, testInfo) => {
    // Skipping here, before anything is written, also keeps the other projects' hooks from running.
    test.skip(testInfo.project.name !== ONLY_PROJECT, `${ONLY_PROJECT} only.`);
    catalog = await createCatalog({
      categories: [{ name: 'Search Tests', hue: 275 }],
      games: [
        { title: `${WORD} Quest`, categories: [0] },
        { title: `${WORD} Arena`, categories: [0] },
        { title: `${WORD} Draft`, categories: [0], status: 'DRAFT' },
      ],
    });
  });

  test.afterAll(async () => {
    if (catalog !== undefined) {
      await removeCatalog(catalog);
    }
  });

  test('the header search finds the published games, and keeps the text on the results page', async ({
    page,
  }) => {
    await page.goto('/');
    const header = page.getByRole('search', { name: 'Site search' });
    await header.getByRole('searchbox').fill(`  ${WORD}  `);
    await header.getByRole('searchbox').press('Enter');
    await expect(page).toHaveURL(`/search?q=++${WORD}++`);
    await expect(
      page.getByRole('heading', { level: 1, name: `Results for “${WORD}”` }),
    ).toBeVisible();
    await expect(page.getByText('2 games found.')).toBeVisible();
    const links = page.getByRole('main').locator('a[href^="/games/"]');
    await expect(links).toHaveCount(2);
    await expect(page.getByRole('main').getByText(`${WORD} Draft`)).toHaveCount(0);
    await expect(
      page.getByRole('search', { name: 'Search again' }).getByRole('searchbox'),
    ).toHaveValue(WORD);
  });

  test('an unknown word shows the empty state', async ({ page }) => {
    await page.goto(`/search?q=${WORD}nothing`);
    await expect(page.getByRole('heading', { name: 'No games match that search' })).toBeVisible();
    await expect(page.getByText('No games found.')).toBeVisible();
  });

  test('works with JavaScript turned off', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    try {
      await page.goto('/');
      const header = page.getByRole('search', { name: 'Site search' });
      await header.getByRole('searchbox').fill(WORD);
      await header.getByRole('searchbox').press('Enter');
      await expect(page).toHaveURL(`/search?q=${WORD}`);
      await expect(page.getByRole('main').locator('a[href^="/games/"]')).toHaveCount(2);
    } finally {
      await context.close();
    }
  });

  test('markup in the text is shown as text', async ({ page }) => {
    await page.goto(`/search?q=${encodeURIComponent('<b id="injected">bold</b>')}`);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Results for “<b id="injected">bold</b>”' }),
    ).toBeVisible();
    await expect(page.locator('#injected')).toHaveCount(0);
  });

  test('is never indexed, and an empty search goes home', async ({ page }) => {
    await page.goto(`/search?q=${WORD}`);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await page.goto('/search?q=%20%20');
    await expect(page).toHaveURL('/');
  });
});
