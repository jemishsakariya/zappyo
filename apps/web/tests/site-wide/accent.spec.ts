/**
 * P8-FE-11: the accent admins choose in the General settings colours the website. A chosen accent is set
 * as `data-accent` on `<html>` and its `--acc` is the one `tokens.css` gives it in the page's theme; purple,
 * the default, sets no attribute. The setting changes every page, so this runs in "Site-wide Chromium";
 * the stored `general` group is put back afterwards.
 */
import type { Page } from '@playwright/test';

import {
  restoreGeneralSettings,
  saveGeneralSettings,
  storeAccent,
  type SavedGeneralSettings,
} from '../support/accent-state';
import { expect, test } from '../support/csp-test';

/** The `--acc` of each accent tested, per theme (ui-ux-design-system.md section 3.3). */
const ACCENT_TEXT_COLOUR = {
  green: { dark: 'oklch(0.64 0.15 155)', light: 'oklch(0.48 0.15 155)' },
  purple: { dark: 'oklch(0.7 0.19 300)', light: 'oklch(0.43 0.22 297)' },
} as const;

let saved: SavedGeneralSettings | undefined;

/** Colour channels may differ by this much: the build writes the tokens in another colour space. */
const CHANNEL_TOLERANCE = 2;

/**
 * The page's `--acc` and the colour it should be in the page's theme, each painted on a canvas and read
 * back as red, green and blue, so both are compared in one colour space.
 */
async function accentColours(
  page: Page,
  accent: keyof typeof ACCENT_TEXT_COLOUR,
): Promise<{ actual: number[]; expected: number[] }> {
  return page.evaluate((colours) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    const rgbOf = (value: string): number[] => {
      const probe = document.createElement('span');
      probe.style.color = value;
      document.body.append(probe);
      const computed = getComputedStyle(probe).color;
      probe.remove();
      if (context === null) {
        return [];
      }
      context.fillStyle = computed;
      context.fillRect(0, 0, 1, 1);
      return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)];
    };
    const theme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
    return { actual: rgbOf('var(--acc)'), expected: rgbOf(colours[theme]) };
  }, ACCENT_TEXT_COLOUR[accent]);
}

/** Checks the page's `--acc` is this accent's colour in the page's theme. */
async function expectAccentColour(
  page: Page,
  accent: keyof typeof ACCENT_TEXT_COLOUR,
): Promise<void> {
  const { actual, expected } = await accentColours(page, accent);
  expect(actual).toHaveLength(3);
  // A colour the canvas could not read would paint black for both.
  expect(Math.max(...expected)).toBeGreaterThan(0);
  expected.forEach((channel, index) => {
    expect(Math.abs((actual[index] ?? -1) - channel)).toBeLessThanOrEqual(CHANNEL_TOLERANCE);
  });
}

test.describe('the site accent', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async () => {
    saved = await saveGeneralSettings();
  });

  test.afterAll(async ({ request }) => {
    if (saved !== undefined) {
      await restoreGeneralSettings(request, saved);
    }
  });

  test('a chosen accent colours the page, and purple sets nothing', async ({ page, request }) => {
    const html = page.locator('html');

    await storeAccent(request, 'green');
    await page.goto('/');
    await expect(html).toHaveAttribute('data-accent', 'green');
    await expectAccentColour(page, 'green');

    await storeAccent(request, 'purple');
    await page.goto('/');
    await expect(html).not.toHaveAttribute('data-accent');
    await expectAccentColour(page, 'purple');
  });
});
