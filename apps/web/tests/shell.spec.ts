/**
 * P1-FE-11: the shell on every page. Header, sidebar and footer; the remembered sidebar choice; the phone
 * drawer; the sidebar reaching the bottom of a long page; the skip link; axe and screenshots in both themes.
 */
import AxeBuilder from '@axe-core/playwright';
import { type APIRequestContext, type Page } from '@playwright/test';

import { dataOf, PublicNavigationSchema, type PublicNavigation } from '@zappyo/validation';

import { readSiteName } from './support/backend-state';
import { expect, test } from './support/csp-test';
import { hideNotFoundGames, hideSidebarCategories } from './support/screenshots';

const THEMES = ['dark', 'light'] as const;

/** The menus the API gives now (the admin panel's, P4-FE-11). */
async function readMenus(request: APIRequestContext): Promise<PublicNavigation> {
  const response = await request.get('/api/v1/navigation');
  expect(response.status()).toBe(200);
  return dataOf(PublicNavigationSchema).parse(await response.json()).data;
}

/**
 * Opens a page in the shell. The home page by default; the screenshots use the 404 page, whose content
 * never changes (the home page shows whatever games exist; tests/home.spec.ts draws it).
 */
async function openHome(page: Page, theme?: (typeof THEMES)[number], path = '/'): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(path);
  if (theme !== undefined) {
    await page.evaluate((name) => {
      document.documentElement.dataset.theme = name;
    }, theme);
  }
  await page.evaluate(() => document.fonts.ready);
}

test('the shell shows the brand from the settings, the header, the menus and the footer', async ({
  page,
  request,
  isMobile,
}) => {
  const siteName = await readSiteName();
  await openHome(page);

  const header = page.getByRole('banner');
  await expect(header.getByRole('link', { name: siteName })).toHaveAttribute('href', '/');
  await expect(header.getByRole('search')).toBeVisible();
  await expect(header.getByRole('link', { name: 'Favorites' })).toBeVisible();
  await expect(header.getByRole('button', { name: /Switch to (light|dark) theme/ })).toBeVisible();
  // Registration is closed by default; the account tests open it in a project of their own.
  await expect(header.getByRole('link', { name: 'Log in' })).toHaveCount(0);

  // The footer's columns are the footer menus the API gives (the seed's Games and Company; Legal only
  // once a policy page is published), in the same order.
  const footer = page.getByRole('contentinfo');
  const menus = await readMenus(request);
  expect(menus.footer.map((section) => section.title)).toContain('Games');
  await expect(footer.getByRole('heading')).toHaveText(
    menus.footer.map((section) => section.title),
  );
  await expect(footer.getByRole('link', { name: 'All games' })).toHaveAttribute('href', '/games');

  const main = page.getByRole('navigation', { name: 'Main' });
  if (isMobile) {
    await expect(main).toBeHidden();
  } else {
    await expect(main.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    await expect(main.getByRole('link')).toHaveText([
      'Home',
      'Recently played',
      'New games',
      'Popular',
      'Favorites',
    ]);
  }
});

test('the search box sends the text to /search', async ({ page }) => {
  await openHome(page);
  const search = page.getByRole('searchbox', { name: 'Search games' });
  await search.fill('block brawl');
  await search.press('Enter');
  await expect(page).toHaveURL('/search?q=block+brawl');
});

test("the header's heart is a 40×40 icon without a number, like the theme button", async ({
  page,
}) => {
  await openHome(page);
  const header = page.getByRole('banner');
  const heart = header.getByRole('link', { name: 'Favorites', exact: true });
  await expect(heart).toHaveText('');
  const heartBox = await heart.boundingBox();
  const themeBox = await header.getByRole('button', { name: /Switch to/ }).boundingBox();
  expect(heartBox).toMatchObject({ width: 40, height: 40 });
  expect(themeBox).toMatchObject({ width: 40, height: 40, y: heartBox?.y });
});

test.describe('on a desktop', () => {
  test.skip(({ isMobile }) => isMobile, 'The phone has the drawer instead.');

  test('the search box starts where the open sidebar ends, and stays there in the rail', async ({
    page,
  }) => {
    await openHome(page);
    const search = page.getByRole('banner').getByRole('search');
    const sidebar = page.locator('#site-sidebar');
    await expect(sidebar).toHaveCSS('width', '232px');
    const sidebarBox = await sidebar.boundingBox();
    const searchLeft = (await search.boundingBox())?.x;
    expect(searchLeft).toBe((sidebarBox?.x ?? 0) + (sidebarBox?.width ?? 0));

    await page.getByRole('button', { name: 'Toggle menu' }).click();
    await expect(sidebar).toHaveCSS('width', '64px');
    expect((await search.boundingBox())?.x).toBe(searchLeft);
  });

  test('collapsing to the rail is remembered after a reload, before any script runs', async ({
    page,
  }) => {
    await openHome(page);
    const sidebar = page.locator('#site-sidebar');
    const toggle = page.getByRole('button', { name: 'Toggle menu' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(sidebar).toHaveCSS('width', '232px');

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(sidebar).toHaveCSS('width', '64px');
    // In the rail the labels are hidden but still name the links.
    await expect(page.getByRole('link', { name: 'Recently played' })).toBeVisible();

    // Hold every Next.js script back: the rail must come from the inline script and CSS alone.
    await page.route('**/_next/static/**/*.js', () => undefined);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('html')).toHaveAttribute('data-sidebar', 'rail');
    await expect(sidebar).toHaveCSS('width', '64px');
  });

  test("the sidebar's background and border reach the bottom of a long page", async ({ page }) => {
    await page.goto('/internal/gallery');
    const sidebar = await page.locator('#site-sidebar').boundingBox();
    const footer = await page.getByRole('contentinfo').boundingBox();
    const pageHeight = await page.evaluate(() => document.documentElement.scrollHeight);
    expect(footer).not.toBeNull();
    expect(sidebar).not.toBeNull();
    expect(pageHeight).toBeGreaterThan(2000);
    // Layout sizes can be fractional; scrollHeight is rounded.
    expect(Math.abs((sidebar?.y ?? 0) + (sidebar?.height ?? 0) - pageHeight)).toBeLessThan(1);
  });

  test('a tablet shows the rail by default', async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 900 });
    await openHome(page);
    await expect(page.locator('#site-sidebar')).toHaveCSS('width', '64px');
    await expect(page.getByRole('button', { name: 'Toggle menu' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });
});

test.describe('on a phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'Only phones have the drawer.');

  test('the drawer opens, keeps focus inside, closes with Esc and returns focus', async ({
    page,
  }) => {
    await openHome(page);
    // Found by its attribute: while the drawer is open the page behind it is hidden from the
    // accessibility tree, so a role query would not find the button.
    const toggle = page.locator('button[aria-label="Toggle menu"]');
    await toggle.click();
    const drawer = page.getByRole('dialog', { name: 'Menu' });
    await expect(drawer).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(drawer.getByRole('link', { name: 'Home' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    for (let step = 0; step < 8; step += 1) {
      await page.keyboard.press('Tab');
      expect(await drawer.evaluate((element) => element.contains(document.activeElement))).toBe(
        true,
      );
    }

    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(toggle).toBeFocused();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  test('following a link in the drawer closes it', async ({ page }) => {
    await openHome(page);
    await page.getByRole('button', { name: 'Toggle menu' }).click();
    await page
      .getByRole('dialog', { name: 'Menu' })
      .getByRole('link', { name: 'Favorites' })
      .click();
    await expect(page).toHaveURL('/favorites');
    await expect(page.getByRole('dialog', { name: 'Menu' })).toBeHidden();
  });
});

test('the skip link is the first stop and moves focus to the page content', async ({ page }) => {
  await openHome(page);
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  await skip.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
});

for (const theme of THEMES) {
  test(`the shell has no accessibility violations in the ${theme} theme`, async ({ page }) => {
    await openHome(page, theme);
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  });

  test(`the shell looks as approved in the ${theme} theme`, async ({ page }) => {
    await openHome(page, theme, '/this-page-does-not-exist');
    await hideSidebarCategories(page);
    await hideNotFoundGames(page);
    await expect(page).toHaveScreenshot(`shell-${theme}.png`);
  });
}
