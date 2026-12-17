/**
 * P6-FE-01: `/submit-game` on the real website and API. The programme's text, the technologies and the
 * file limits are in the server's HTML (JavaScript off); the limits are the ones stored in the
 * `submissions` settings; the page has its metadata, breadcrumb and JSON-LD, and no accessibility
 * violation. Whether the form or the closed notice shows is the site-wide tests' part
 * (`site-wide/submit-game.spec.ts`, `site-wide/submissions-closed.spec.ts`): other tests open and close
 * submissions while these run, so these hold either way.
 */
import AxeBuilder from '@axe-core/playwright';

import { fakeBotCheck } from './support/bot-check-fake';
import { expect, test } from './support/csp-test';
import { withClient } from './support/database';

const PATH = '/submit-game';

/** The settings' defaults (decision 0028 section 3), for a group never saved. */
const DEFAULT_LIMITS = { maxZipSizeMb: 500, maxImageSizeMb: 5, maxScreenshots: 8 };

async function storedLimits(): Promise<typeof DEFAULT_LIMITS> {
  return withClient(async (client) => {
    const result = await client.query<{ value: Partial<typeof DEFAULT_LIMITS> }>(
      `select value from site_settings where group_key = 'submissions'`,
    );
    return { ...DEFAULT_LIMITS, ...result.rows[0]?.value };
  });
}

test.describe('with JavaScript off', () => {
  test.use({ javaScriptEnabled: false });

  test('explains the programme with the stored limits, in the server’s HTML', async ({ page }) => {
    const response = await page.goto(PATH);
    expect(response?.status()).toBe(200);
    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { level: 1, name: 'Submit your game' })).toBeVisible();
    for (const heading of [
      'Why publish with us',
      'Supported game technologies',
      'Submission requirements',
      'Technical requirements',
      'How the review works',
      'Intellectual property',
      'Ads and money',
      'Questions?',
      'Send us your game',
    ]) {
      await expect(main.getByRole('heading', { level: 2, name: heading })).toBeVisible();
    }
    const limits = await storedLimits();
    const requirements = main.getByRole('region', { name: 'Submission requirements' });
    await expect(requirements).toContainText(`up to ${String(limits.maxZipSizeMb)} MB`);
    await expect(requirements).toContainText(
      `An icon: a square PNG, JPEG or WebP image, up to ${String(limits.maxImageSizeMb)} MB.`,
    );
    await expect(requirements).toContainText(`Up to ${String(limits.maxScreenshots)} screenshots`);
    await expect(
      main.getByRole('region', { name: 'Supported game technologies' }).getByRole('listitem'),
    ).not.toHaveCount(0);
    await expect(main.getByRole('link', { name: 'contact form' })).toHaveAttribute(
      'href',
      '/contact-us',
    );
  });
});

test('has its title, description, canonical address, breadcrumb and JSON-LD', async ({ page }) => {
  await fakeBotCheck(page, 'pass');
  await page.goto(PATH);
  await expect(page).toHaveTitle(/^Submit your game/);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /.+/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/submit-game$/);
  const breadcrumb = page.getByRole('navigation', { name: 'Breadcrumb' });
  await expect(breadcrumb.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
  await expect(breadcrumb).toContainText('Submit your game');
  const jsonLd = await page.locator('script[type="application/ld+json"]').allTextContents();
  expect(jsonLd.some((text) => text.includes('"BreadcrumbList"'))).toBe(true);
});

for (const theme of ['dark', 'light']) {
  test(`has no accessibility violations in the ${theme} theme`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await fakeBotCheck(page, 'pass');
    await page.goto(PATH);
    await page.evaluate((name) => {
      document.documentElement.dataset.theme = name;
    }, theme);
    await expect(page.getByRole('heading', { level: 2, name: 'Send us your game' })).toBeVisible();
    const results = await new AxeBuilder({ page }).include('main').analyze();
    expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  });
}
