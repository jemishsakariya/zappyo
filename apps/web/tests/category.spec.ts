/**
 * P3-FE-06: the category page. The tests make categories of their own (fixed names, random slugs) with 26
 * games, enough for two pages of 24, and delete them at the end.
 */
import AxeBuilder from '@axe-core/playwright';
import { type Page } from '@playwright/test';

import { createCatalog, removeCatalog, type Catalog, type GameSpec } from './support/catalog-state';
import { expect, test } from './support/csp-test';
import { unstickHeader } from './support/screenshots';

/** The one project these tests run in: they share the categories they make. */
const ONLY_PROJECT = 'Desktop Chromium';

const THEMES = ['dark', 'light'] as const;

const TITLES = [
  'Neon Drift',
  'Pixel Rally',
  'Turbo Lane',
  'Night Racer',
  'Dune Buggy',
  'Rocket Kart',
  'Street Sprint',
  'Hill Climb',
  'Moto Rush',
  'Lap King',
  'Drag Strip',
  'Snow Rally',
  'Canyon Run',
  'Grid Racer',
  'Top Gear Up',
  'Burnout Bay',
  'Coast Cruise',
  'Pit Stop',
  'Volt Racer',
  'Track Star',
  'Dirt Dash',
  'Sky Circuit',
  'Retro Racer',
  'Final Lap',
  'Photo Finish',
  'Last Corner',
] as const;

// Category indexes: 0 Speedway (with a description), 1 Drift (inside Speedway), 2 Plain (no description),
// 3 Secret (hidden). Tag indexes: 0 Cars, 1 Night, 2 Retro.
const GAMES: GameSpec[] = [
  ...TITLES.map((title, index) => ({
    title,
    categories: [0],
    tags: index % 3 === 0 ? [0, 1] : [0],
  })),
  { title: 'Slide Master', categories: [1], tags: [2] },
  { title: 'Plain Jane', categories: [2] },
  { title: 'Hidden Gem', categories: [3] },
];

const LAST_TITLE = TITLES[TITLES.length - 1] ?? '';

let catalog: Catalog | undefined;

function slugOf(index: number): string {
  const slug = catalog?.categories[index]?.slug;
  if (slug === undefined) {
    throw new Error('The test categories were not made.');
  }
  return slug;
}

async function open(page: Page, path: string): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(path);
  await page.evaluate(() => document.fonts.ready);
}

/** The titles of the games listed, read from their links (`/games/{slug}`), in page order. */
async function gameTitles(page: Page): Promise<string[]> {
  const hrefs = await page
    .getByRole('main')
    .locator('a[href^="/games/"]')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));
  return hrefs.map(
    (href) => catalog?.games.find((game) => href === `/games/${game.slug}`)?.name ?? href,
  );
}

test.describe('the category page', () => {
  test.describe.configure({ mode: 'serial' });

  // eslint-disable-next-line no-empty-pattern -- Playwright gives testInfo only after the fixtures argument
  test.beforeAll(async ({}, testInfo) => {
    // Skipping here, before anything is written, also keeps the other projects' hooks from running.
    test.skip(testInfo.project.name !== ONLY_PROJECT, `${ONLY_PROJECT} only.`);
    catalog = await createCatalog({
      categories: [
        {
          name: 'Speedway',
          hue: 35,
          descriptionHtml:
            '<p>Racing games put you behind the wheel. Learn each track, find the fastest line and ' +
            'beat your best lap.</p>',
        },
        { name: 'Drift', hue: 200, parent: 0 },
        { name: 'Plain', hue: null },
        { name: 'Secret', hue: 300, isVisible: false },
      ],
      tags: [{ name: 'Cars' }, { name: 'Night' }, { name: 'Retro' }],
      games: GAMES,
    });
  });

  test.afterAll(async () => {
    if (catalog !== undefined) {
      await removeCatalog(catalog);
    }
  });

  test('lists the first 24 games with the banner, the tag pills and the About panel', async ({
    page,
  }) => {
    await open(page, `/category/${slugOf(0)}`);
    await expect(page).toHaveTitle(/^Speedway Games/);
    await expect(page.getByRole('heading', { level: 1, name: 'Speedway Games' })).toBeVisible();
    expect(await gameTitles(page)).toEqual(TITLES.slice(0, 24));
    const pills = page.getByRole('list', { name: 'Tags in Speedway Games' }).getByRole('link');
    await expect(pills).toHaveText(['# Cars', '# Night']);
    await expect(pills.first()).toHaveAttribute('href', `/tag/${catalog?.tags[0]?.slug ?? ''}`);
    await expect(
      page.getByRole('heading', { level: 2, name: 'About Speedway Games' }),
    ).toBeVisible();
    await expect(page.getByText('Learn each track')).toBeVisible();
  });

  test('the sort switch changes the address and the order', async ({ page }) => {
    await open(page, `/category/${slugOf(0)}`);
    await page
      .getByRole('navigation', { name: 'Sort games' })
      .getByRole('link', { name: 'Newest' })
      .click();
    await expect(page).toHaveURL(`/category/${slugOf(0)}?sort=new`);
    await expect.poll(async () => (await gameTitles(page))[0]).toBe(LAST_TITLE);
    expect(await gameTitles(page)).toEqual([...TITLES].reverse().slice(0, 24));
  });

  test('the page 2 link shows the rest, and a page past the last is a 404', async ({ page }) => {
    await open(page, `/category/${slugOf(0)}`);
    await page
      .getByRole('navigation', { name: 'Pagination' })
      .getByRole('link', { name: 'Page 2' })
      .click();
    await expect(page).toHaveURL(`/category/${slugOf(0)}?page=2`);
    await expect.poll(() => gameTitles(page)).toEqual(TITLES.slice(24));

    const beyond = await page.goto(`/category/${slugOf(0)}?page=3`);
    expect(beyond?.status()).toBe(404);
  });

  test('a sub-category links its parent in the breadcrumb', async ({ page }) => {
    await open(page, `/category/${slugOf(1)}`);
    const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb' });
    await expect(breadcrumb.getByRole('link', { name: 'Speedway' })).toHaveAttribute(
      'href',
      `/category/${slugOf(0)}`,
    );
    expect(await gameTitles(page)).toEqual(['Slide Master']);
  });

  test('leaves the About panel out when the category has no description', async ({ page }) => {
    await open(page, `/category/${slugOf(2)}`);
    expect(await gameTitles(page)).toEqual(['Plain Jane']);
    await expect(page.getByRole('heading', { name: 'About Plain Games' })).toHaveCount(0);
  });

  test('an unknown or hidden category is a 404', async ({ page }) => {
    const unknown = await page.goto(`/category/no-such-category-${catalog?.suffix ?? ''}`);
    expect(unknown?.status()).toBe(404);
    const hidden = await page.goto(`/category/${slugOf(3)}`);
    expect(hidden?.status()).toBe(404);
  });

  for (const theme of THEMES) {
    test(`has no accessibility violations and matches its screenshot in the ${theme} theme`, async ({
      page,
    }) => {
      await open(page, `/category/${slugOf(0)}`);
      await page.evaluate((name) => {
        document.documentElement.dataset.theme = name;
      }, theme);
      const results = await new AxeBuilder({ page }).include('main').analyze();
      expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual(
        [],
      );
      await unstickHeader(page);
      await expect(page.getByRole('main')).toHaveScreenshot(`category-${theme}.png`);
    });
  }
});
