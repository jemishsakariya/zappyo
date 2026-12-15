/**
 * P1-FE-12: the 404 page, the error page with "Try again", and noindex outside production.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

import { readSiteName } from './support/backend-state';

test('an unknown URL answers 404 with the branded page inside the shell', async ({ page }) => {
  const response = await page.goto('/this-page-does-not-exist');
  expect(response?.status()).toBe(404);

  await expect(page.getByRole('heading', { level: 1 })).toHaveText("We couldn't find that page");
  await expect(
    page.getByRole('main').getByRole('link', { name: 'Go to the home page' }),
  ).toHaveAttribute('href', '/');
  await expect(
    page.getByRole('main').getByRole('searchbox', { name: 'Search games' }),
  ).toBeVisible();
  await expect(page.getByRole('banner')).toBeVisible();
  await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute('content', /noindex/);

  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
});

test.describe('a page that fails', () => {
  test.skip(({ isMobile }) => isMobile, 'Uses a cookie the other project would also see.');

  test('shows the error page without internals, and Try again recovers', async ({
    page,
    context,
    baseURL,
  }) => {
    await context.addCookies([{ name: 'zappyo-test-fail', value: '1', url: baseURL ?? '' }]);
    const response = await page.goto('/internal/gallery/error-check');
    expect(response?.status()).toBe(500);

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Something went wrong');
    await expect(page.getByRole('banner')).toBeVisible();
    const html = await page.content();
    expect(html).not.toContain('internal-detail-that-must-not-leak');
    expect(html).not.toMatch(/\n\s+at \S+ \(/);
    expect(html).not.toContain('node_modules');

    await context.clearCookies({ name: 'zappyo-test-fail' });
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('The page loaded');
  });
});

test('outside production every page says noindex, and the home title starts with the site name', async ({
  page,
}) => {
  await page.goto('/');
  const title = await page.title();
  expect(title.startsWith(`${await readSiteName()}: `)).toBe(true);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
});
