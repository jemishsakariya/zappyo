/**
 * P4-FE-07: the shared rich-text renderer in a real browser, on the gallery's content page. A wide table
 * scrolls inside its own box and never widens the page on a phone; headings carry their anchors; unsafe
 * markup is gone; axe passes in both themes.
 */
import AxeBuilder from '@axe-core/playwright';

import { expect, test } from './support/csp-test';

const PATH = '/internal/gallery/content';

test('a wide table scrolls inside its box and the page does not scroll sideways', async ({
  page,
}) => {
  await page.goto(PATH);
  const sample = page.getByTestId('rich-text-sample');
  const box = sample.locator('table').locator('xpath=..');
  await expect(box).toHaveAttribute('tabindex', '0');

  const sizes = await box.evaluate((element) => ({
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
    pageScrollWidth: document.documentElement.scrollWidth,
    pageWidth: document.documentElement.clientWidth,
  }));
  expect(sizes.pageScrollWidth).toBeLessThanOrEqual(sizes.pageWidth);
  if (test.info().project.name.startsWith('Phone')) {
    // On a phone the table is wider than its box: the box scrolls, not the page.
    expect(sizes.scrollWidth).toBeGreaterThan(sizes.clientWidth);
  }

  // The box takes the keyboard focus, so it can be scrolled without a mouse.
  await box.focus();
  await expect(box).toBeFocused();
});

test('headings carry unique anchors and unsafe markup is gone', async ({ page }) => {
  await page.goto(PATH);
  const sample = page.getByTestId('rich-text-sample');
  await expect(sample.locator('h2')).toHaveCount(2);
  expect(
    await sample.locator('h2, h3').evaluateAll((headings) => headings.map((h) => h.id)),
  ).toEqual(['how-to-play', 'controls', 'how-to-play-2']);
  await expect(sample.locator('script')).toHaveCount(0);
  await expect(sample.locator('[onclick]')).toHaveCount(0);
  await expect(sample.getByRole('link', { name: 'full guide' })).toHaveAttribute(
    'rel',
    'noopener nofollow',
  );
  await expect(sample.getByRole('link', { name: 'FAQ' })).not.toHaveAttribute('rel', /./);
});

for (const theme of ['dark', 'light'] as const) {
  test(`rich text passes axe in the ${theme} theme`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(PATH);
    await page.evaluate((name) => {
      document.documentElement.dataset.theme = name;
    }, theme);
    const results = await new AxeBuilder({ page })
      .include('[data-testid="rich-text-sample"]')
      .analyze();
    expect(results.violations).toEqual([]);
  });
}
