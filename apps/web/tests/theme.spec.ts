/**
 * P1-FE-09: the theme switch. The choice applies at once, survives a reload, is already there at first
 * paint, and without JavaScript the site default is used.
 */
import { dataOf, PublicSettingsSchema } from '@zappyo/validation';
import { type APIRequestContext } from '@playwright/test';

import { expect, test } from './support/csp-test';

const STORAGE_KEY = 'zappyo:theme:v1';

async function siteDefaultTheme(request: APIRequestContext): Promise<string> {
  const response = await request.get('/api/v1/settings');
  return dataOf(PublicSettingsSchema).parse(await response.json()).data.defaultTheme;
}

test('the toggle switches the theme at once and the choice survives a reload', async ({ page }) => {
  await page.goto('/internal/gallery');
  const html = page.locator('html');
  const startTheme = await html.getAttribute('data-theme');
  const otherTheme = startTheme === 'dark' ? 'light' : 'dark';

  await page.getByRole('button', { name: `Switch to ${otherTheme} theme` }).click();
  await expect(html).toHaveAttribute('data-theme', otherTheme);
  expect(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY)).toBe(otherTheme);

  await page.reload();
  await expect(html).toHaveAttribute('data-theme', otherTheme);
  await expect(page.getByRole('button', { name: `Switch to ${startTheme} theme` })).toBeVisible();
});

test('the saved theme is already applied at first paint, before any bundle runs', async ({
  page,
  request,
}) => {
  const savedTheme = (await siteDefaultTheme(request)) === 'dark' ? 'light' : 'dark';
  await page.addInitScript(
    ([key, theme]) => {
      localStorage.setItem(key, theme);
    },
    [STORAGE_KEY, savedTheme] as const,
  );

  // Hold back every Next.js script, so only the inline theme script can have run.
  const heldScripts: Array<() => Promise<void>> = [];
  await page.route('**/_next/static/**/*.js', (route) => {
    heldScripts.push(() => route.continue());
  });

  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', savedTheme);

  const colours = await page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.backgroundColor = 'var(--bg)';
    document.body.append(probe);
    const expected = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return { body: getComputedStyle(document.body).backgroundColor, expected };
  });
  expect(colours.body).toBe(colours.expected);
  expect(heldScripts.length).toBeGreaterThan(0);

  await Promise.all(heldScripts.map((release) => release()));
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the page uses the site default theme', async ({ page, request }) => {
    const defaultTheme = await siteDefaultTheme(request);
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', defaultTheme);
  });
});
