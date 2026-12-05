/**
 * P1-FE-05: the component gallery. Screenshots in both themes (the project sets desktop or phone width),
 * axe in both themes, and the FAQ item's keyboard behaviour in a real browser.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const THEMES = ['dark', 'light'] as const;

async function openGallery(page: Page, theme: (typeof THEMES)[number]): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/internal/gallery');
  await page.evaluate((name) => {
    document.documentElement.dataset.theme = name;
  }, theme);
  await page.evaluate(() => document.fonts.ready);
}

for (const theme of THEMES) {
  test(`gallery looks as approved in the ${theme} theme`, async ({ page }) => {
    await openGallery(page, theme);
    await expect(page).toHaveScreenshot(`gallery-${theme}.png`, { fullPage: true });
  });

  test(`gallery has no accessibility violations in the ${theme} theme`, async ({ page }) => {
    await openGallery(page, theme);
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  });
}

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
