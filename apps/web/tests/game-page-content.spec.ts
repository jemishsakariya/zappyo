/**
 * P3-FE-12: the full game page on the real website and API. A game with every block filled in (written
 * straight to PostgreSQL, as an admin saving it would) shows all of it in the server HTML, so it is there
 * without JavaScript; "More like this" and "Popular right now" link to other games; a script an admin's
 * description smuggled in never runs. The screenshots are of the info panel and "More like this", whose
 * games are the test's own; "Popular right now" depends on every game in the database, so it is not drawn.
 */
import { type Page } from '@playwright/test';

import { createCatalog, removeCatalog, type Catalog } from './support/catalog-state';
import { expect, test } from './support/csp-test';
import { withClient } from './support/database';
import { unstickHeader } from './support/screenshots';

/** The one project these tests run in: they share the games they make. */
const ONLY_PROJECT = 'Desktop Chromium';

const TITLES = [
  'Gem Cascade',
  'Word Weaver',
  'Maze Mice',
  'Color Sort',
  'Sushi Slide',
  'Train Track',
  'Hex Builder',
];

let catalog: Catalog | undefined;

function pageGame(): { id: string; slug: string } {
  const game = catalog?.games[0];
  if (game === undefined) {
    throw new Error('The test catalogue has no game.');
  }
  return game;
}

/** Fills in every block of the page's game, with a script hidden in its description. */
async function fillInContent(gameId: string): Promise<void> {
  await withClient(async (client) => {
    await client.query(
      `update games set
         long_description_html = $2, how_to_play_html = $3, features_html = $4, tips_html = $5,
         controls = $6::jsonb, developer_name = 'Kite & Co.', developer_website = 'https://kite.example',
         publisher = 'Kite & Co.', released_at = '2026-07-14', plays_count = 4700000,
         content_updated_at = now() - interval '20 days', age_classification = 'ALL_AGES'
       where id = $1`,
      [
        gameId,
        '<p>Gem Cascade is a free puzzle game you can play instantly in your browser. Match, sort, slide ' +
          'and think your way through hand-made levels.</p>' +
          '<script>window.descriptionScriptRan = true</script>' +
          '<img src="x" onerror="window.descriptionScriptRan = true">',
        '<p>Clear each level by placing pieces in the right order. Plan a few moves ahead; levels get ' +
          'trickier as you go, and you can undo a move at any time.</p>',
        '<ul><li>Sixty hand-made levels</li><li>Undo any move</li></ul>',
        '<p>Start with the corners.</p>',
        JSON.stringify([
          { key: 'Mouse / tap', action: 'Select and drag' },
          { key: 'Z', action: 'Undo' },
          { key: 'R', action: 'Restart level' },
        ]),
      ],
    );
  });
}

async function openGame(page: Page): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`/games/${pageGame().slug}`);
  await page.evaluate(() => document.fonts.ready);
}

test.describe('the full game page', () => {
  test.describe.configure({ mode: 'serial' });

  // eslint-disable-next-line no-empty-pattern -- Playwright gives testInfo only after the fixtures argument
  test.beforeAll(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== ONLY_PROJECT, `${ONLY_PROJECT} only.`);
    catalog = await createCatalog({
      categories: [{ name: 'Puzzle', hue: 190 }],
      tags: [{ name: 'puzzle' }, { name: '2d' }, { name: 'mobile' }],
      games: TITLES.map((title, index) => ({
        title,
        categories: [0],
        ...(index === 0 ? { tags: [0, 1, 2] } : {}),
      })),
    });
    await fillInContent(pageGame().id);
  });

  test.afterAll(async () => {
    if (catalog !== undefined) {
      await removeCatalog(catalog);
    }
  });

  test('every block is in the server HTML, so it shows without JavaScript', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    try {
      const page = await context.newPage();
      await page.goto(`/games/${pageGame().slug}`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Gem Cascade');
      for (const heading of ['How to play', 'Controls', 'Features', 'Tips and tricks', 'Details']) {
        await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
      }
      await expect(page.getByText('4.7M plays')).toBeVisible();
      await expect(page.locator('kbd')).toHaveText(['Mouse / tap', 'Z', 'R']);
      await expect(page.getByText('Start with the corners.')).toBeVisible();
      const pills = page.getByRole('list', { name: 'Categories and tags' }).getByRole('link');
      await expect(pills).toHaveText(['Puzzle', '# 2d', '# mobile', '# puzzle']);
      await expect(page.getByText('Released Jul 2026')).toBeVisible();
      await expect(page.getByRole('link', { name: 'Kite & Co.' })).toHaveAttribute(
        'href',
        'https://kite.example',
      );
    } finally {
      await context.close();
    }
  });

  test('the server HTML has the Play screen in place, with no loading placeholder to swap', async ({
    request,
  }) => {
    // A placeholder streamed before the player is swapped for it once the rest arrives, which moved the page
    // by the height of the action bar (layout shift 0.135 on a phone, P3-PL-05).
    const html = await (await request.get(`/games/${pageGame().slug}`)).text();
    const main = html.slice(html.indexOf('<main'));
    expect(main).not.toContain('animate-pulse');
    expect(main).not.toContain('<template id="B:');
    expect(main.indexOf('>Play<')).toBeGreaterThan(-1);
    expect(main.indexOf('>Play<')).toBeLessThan(main.indexOf('How to play'));
  });

  test('"More like this" and "Popular right now" link to other games', async ({ page }) => {
    await openGame(page);
    const related = page.getByRole('region', { name: 'More like this' }).getByRole('link');
    await expect(related).toHaveCount(6);
    const relatedHrefs = await related.evaluateAll((links) =>
      links.map((link) => link.getAttribute('href')),
    );
    expect(new Set(relatedHrefs)).toEqual(
      new Set(catalog?.games.slice(1).map((game) => `/games/${game.slug}`)),
    );

    const popular = page.getByRole('region', { name: 'Popular right now' }).getByRole('link');
    await expect(popular.first()).toBeVisible();
    const popularHrefs = await popular.evaluateAll((links) =>
      links.map((link) => link.getAttribute('href') ?? ''),
    );
    expect(popularHrefs.length).toBeLessThanOrEqual(16);
    expect(popularHrefs.every((href) => href.startsWith('/games/'))).toBe(true);
    expect(popularHrefs).not.toContain(`/games/${pageGame().slug}`);
  });

  test('a script in a description never runs', async ({ page }) => {
    await openGame(page);
    await expect(page.getByText('hand-made levels.')).toBeVisible();
    expect(await page.evaluate(() => 'descriptionScriptRan' in window)).toBe(false);
    const html = await page.content();
    expect(html).not.toContain('descriptionScriptRan');
  });

  test('looks like the prototype’s game page', async ({ page }) => {
    await openGame(page);
    await unstickHeader(page);
    const panel = page.locator('section').filter({ has: page.getByRole('heading', { level: 1 }) });
    // "Updated … ago" moves with the date of the run.
    await expect(panel).toHaveScreenshot('game-info-panel.png', {
      mask: [panel.getByText(/^Updated /)],
    });
    await expect(page.getByRole('region', { name: 'More like this' })).toHaveScreenshot(
      'game-related-panel.png',
    );
  });
});
