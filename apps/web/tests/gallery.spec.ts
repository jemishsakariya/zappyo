/**
 * P1-FE-05: the component gallery. Screenshots in both themes (the project sets desktop or phone width),
 * axe in both themes, and the FAQ item's keyboard behaviour in a real browser.
 */
import AxeBuilder from '@axe-core/playwright';
import { type Page } from '@playwright/test';

import { readSiteName } from './support/backend-state';
import { expect, test } from './support/csp-test';
import { hideSidebarCategories } from './support/screenshots';

const THEMES = ['dark', 'light'] as const;

async function openGallery(
  page: Page,
  theme: (typeof THEMES)[number],
  path = '/internal/gallery',
): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(path);
  await page.evaluate((name) => {
    document.documentElement.dataset.theme = name;
  }, theme);
  await page.evaluate(() => document.fonts.ready);
}

for (const theme of THEMES) {
  test(`gallery looks as approved in the ${theme} theme`, async ({ page }) => {
    await openGallery(page, theme);
    await hideSidebarCategories(page);
    await expect(page).toHaveScreenshot(`gallery-${theme}.png`, { fullPage: true });
  });

  test(`gallery has no accessibility violations in the ${theme} theme`, async ({ page }) => {
    await openGallery(page, theme);
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  });
}

// P3-FE-02 and P3-FE-03: tiles, cards, grids and their skeletons; sections and rows.
const PAGES = [
  { name: 'game-surfaces', path: '/internal/gallery/games' },
  { name: 'sections', path: '/internal/gallery/sections' },
] as const;

for (const { name, path } of PAGES) {
  for (const theme of THEMES) {
    test(`${name} look as approved in the ${theme} theme`, async ({ page }) => {
      await openGallery(page, theme, path);
      // Lazy images load only near the screen, so bring each one into view first.
      for (const image of await page.locator('main img').all()) {
        await image.scrollIntoViewIfNeeded();
        await expect(image).toHaveJSProperty('complete', true);
      }
      // Bringing an image into view also scrolls the sideways strips: put them and the page back.
      await page.evaluate(() => {
        for (const element of document.querySelectorAll('main *')) {
          element.scrollLeft = 0;
        }
        window.scrollTo(0, 0);
      });
      await hideSidebarCategories(page);
      await expect(page).toHaveScreenshot(`${name}-${theme}.png`, { fullPage: true });
    });

    test(`${name} have no accessibility violations in the ${theme} theme`, async ({ page }) => {
      await openGallery(page, theme, path);
      const results = await new AxeBuilder({ page }).analyze();
      expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual(
        [],
      );
    });
  }
}

test('a strip scrolls sideways with the keyboard and the page does not', async ({ page }) => {
  await page.goto('/internal/gallery/sections');
  const strip = page.getByRole('region', { name: 'New this week' });
  await strip.focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => strip.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  const pageScrollsSideways = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(pageScrollsSideways).toBe(false);
});

test('the gallery is not indexed', async ({ page }) => {
  await page.goto('/internal/gallery');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
});

test('an FAQ item opens with Enter and closes with Space', async ({ page }) => {
  await page.goto('/internal/gallery');
  const summary = page.locator('summary', { hasText: 'Is every game free?' });
  const details = page.locator('details', { has: summary });

  await summary.focus();
  await expect(details).not.toHaveAttribute('open');
  await page.keyboard.press('Enter');
  await expect(details).toHaveAttribute('open');
  await page.keyboard.press('Space');
  await expect(details).not.toHaveAttribute('open');
});

test('a client component loads the public settings through /api', async ({ page }) => {
  const settingsRequest = page.waitForRequest((request) =>
    request.url().endsWith('/api/v1/settings'),
  );
  await page.goto('/internal/gallery');
  await page.getByRole('button', { name: 'Load settings in the browser' }).click();
  await settingsRequest;
  await expect(page.locator('output')).toHaveText(await readSiteName());
});
