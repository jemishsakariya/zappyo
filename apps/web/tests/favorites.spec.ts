/**
 * P3-FE-10: favorites kept on the device. The heart on the game page, the header count, the marks on cards
 * and `/favorites` read one list, change together and survive a reload; a game players can no longer see
 * leaves the page; the count never moves the header.
 */
import { type Page } from '@playwright/test';

import { createCatalog, removeCatalog, type Catalog } from './support/catalog-state';
import { expect, test } from './support/csp-test';
import { withClient } from './support/database';

/** The one project these tests run in: they share the games they make. */
const ONLY_PROJECT = 'Desktop Chromium';

const STORAGE_KEY = 'zappyo:favorites:v1';

let catalog: Catalog | undefined;

function gameAt(index: number): { slug: string; name: string } {
  const game = catalog?.games[index];
  if (game === undefined) {
    throw new Error(`No game ${String(index)} in the test catalogue.`);
  }
  return game;
}

/** The card of one game in the page's main grid. */
function cardOf(page: Page, slug: string) {
  return page
    .getByRole('main')
    .locator('li')
    .filter({ has: page.locator(`a[href="/games/${slug}"]`) });
}

/** The games a grid shows, by slug, in order. */
async function slugsOnPage(page: Page): Promise<string[]> {
  const hrefs = await page
    .getByRole('main')
    .locator('li a[href^="/games/"]')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));
  return hrefs.map((href) => href.replace('/games/', ''));
}

async function saveOnDevice(page: Page, slugs: string[]): Promise<void> {
  await page.evaluate(
    ([key, value]) => {
      window.localStorage.setItem(key, value);
    },
    [STORAGE_KEY, JSON.stringify(slugs)] as const,
  );
}

test.describe('favorites', () => {
  test.describe.configure({ mode: 'serial' });

  // eslint-disable-next-line no-empty-pattern -- Playwright gives testInfo only after the fixtures argument
  test.beforeAll(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== ONLY_PROJECT, `${ONLY_PROJECT} only.`);
    catalog = await createCatalog({
      categories: [{ name: 'Hearts', hue: 350 }],
      games: [
        { title: 'Heart Game One', categories: [0] },
        { title: 'Heart Game Two', categories: [0] },
        { title: 'Heart Game Three', categories: [0] },
      ],
    });
  });

  test.afterAll(async () => {
    if (catalog !== undefined) {
      await removeCatalog(catalog);
    }
  });

  test('hearting a game updates the button, the count and the page at once, and survives a reload', async ({
    page,
  }) => {
    const header = page.getByRole('banner');
    const favoritesLink = header.getByRole('link', { name: 'Favorites' });
    const count = header.getByTestId('favorites-count');

    await page.goto(`/games/${gameAt(0).slug}`);
    const heart = page.getByRole('button', { name: 'Add to favorites' });
    await expect(heart).toBeEnabled();
    await expect(heart).toHaveAttribute('aria-pressed', 'false');
    await expect(count).toHaveText('');
    const widthBefore = (await favoritesLink.boundingBox())?.width;

    await heart.click();
    const pressed = page.getByRole('button', { name: 'Remove from favorites' });
    await expect(pressed).toHaveAttribute('aria-pressed', 'true');
    await expect(count).toHaveText('1 saved');
    // The count's space is reserved: the header does not move when it fills in.
    expect((await favoritesLink.boundingBox())?.width).toBe(widthBefore);

    await page.goto(`/games/${gameAt(1).slug}`);
    await page.getByRole('button', { name: 'Add to favorites' }).click();
    await expect(count).toHaveText('2 saved');

    await favoritesLink.click();
    await expect(page).toHaveURL(/\/favorites$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Your Favorites' })).toBeVisible();
    await expect(cardOf(page, gameAt(0).slug)).toBeVisible();
    expect(await slugsOnPage(page)).toEqual([gameAt(1).slug, gameAt(0).slug]);

    await page.reload();
    await expect(cardOf(page, gameAt(0).slug)).toBeVisible();
    expect(await slugsOnPage(page)).toEqual([gameAt(1).slug, gameAt(0).slug]);
    await expect(count).toHaveText('2 saved');

    await page.goto(`/games/${gameAt(0).slug}`);
    await expect(page.getByRole('button', { name: 'Remove from favorites' })).toBeEnabled();
  });

  test('cards in lists carry the heart mark of a favorite', async ({ page }) => {
    await page.goto('/');
    await saveOnDevice(page, [gameAt(1).slug]);
    await page.goto(`/category/${catalog?.categories[0]?.slug ?? ''}`);

    await expect(
      cardOf(page, gameAt(1).slug).getByRole('img', { name: 'In your favorites' }),
    ).toBeVisible();
    await expect(
      cardOf(page, gameAt(0).slug).getByRole('img', { name: 'In your favorites' }),
    ).toHaveCount(0);
  });

  test('the page removes a game, and a game players can no longer see leaves it', async ({
    page,
  }) => {
    await page.goto('/');
    await saveOnDevice(page, [gameAt(2).slug, gameAt(0).slug]);
    await page.goto('/favorites');
    await expect(cardOf(page, gameAt(2).slug)).toBeVisible();
    expect(await slugsOnPage(page)).toEqual([gameAt(2).slug, gameAt(0).slug]);

    await withClient(async (client) => {
      await client.query(`update games set status = 'HIDDEN' where id = $1`, [
        catalog?.games[2]?.id,
      ]);
    });
    await page.reload();
    await expect(cardOf(page, gameAt(0).slug)).toBeVisible();
    expect(await slugsOnPage(page)).toEqual([gameAt(0).slug]);

    await page.getByRole('button', { name: `Remove ${gameAt(0).name} from favorites` }).click();
    await expect(page.getByRole('heading', { name: 'No favorites yet' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'No favorites yet' })).toBeVisible();
  });

  test('the page is not indexed and its banner is in the server HTML, without any game', async ({
    page,
    request,
  }) => {
    const response = await request.get('/favorites');
    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html).toContain('Your Favorites');
    expect(html).toContain('Stored on this device until you log in.');
    expect(html).not.toContain('No favorites yet');

    await page.goto('/favorites');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  });
});
