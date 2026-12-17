/**
 * P8-AD-08: the building blocks of the panel look the same from one change to the next, in both themes.
 * Each gallery section is compared with its approved image (`tests/__screenshots__/Desktop Chromium/…`);
 * a difference fails until someone looks at it and accepts the new image on purpose
 * (kyp/adminpanel/testing.md section 8). The approved images are drawn by Desktop Chromium only, so the
 * other browsers skip this file.
 */
import type { Page } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { expect, setTheme, test, THEMES } from './support/fixtures';
import { GALLERY_IS_REACHABLE, GALLERY_SKIP_REASON } from './support/gallery';

test.skip(!GALLERY_IS_REACHABLE, GALLERY_SKIP_REASON);

const ONLY_PROJECT = 'Desktop Chromium';

/** The sections drawn: the ones whose look is all made of shared building blocks and fixed sample data. */
const SECTIONS = [
  'Empty states',
  'Error state',
  'Status badges',
  'Data table',
  'Form',
  'Drag and drop',
  'Skeletons',
] as const;

// The sample table shows fixed dates; a fixed zone and language keep them the same on every machine. A
// tall window holds the longest section whole, so the form's sticky save bar sits where it belongs.
test.use({ timezoneId: 'UTC', locale: 'en-GB', viewport: { width: 1440, height: 1800 } });

test.beforeEach(async ({ context, page }, testInfo) => {
  test.skip(testInfo.project.name !== ONLY_PROJECT, `${ONLY_PROJECT} only.`);
  await signInThroughApi(context, await createTestAdmin());
  await page.goto('/internal/gallery');
  await expect(page.getByRole('heading', { level: 1, name: 'Building blocks' })).toBeVisible();
  // The skeletons stay busy on purpose, so the settled check skips them.
  await expect(page.getByRole('heading', { level: 2, name: 'Skeletons' })).toBeVisible();
});

/** A gallery section, found by its heading. */
function section(page: Page, title: string): ReturnType<Page['locator']> {
  return page
    .locator('section')
    .filter({ has: page.getByRole('heading', { level: 2, name: title, exact: true }) });
}

/** Switches the theme and waits for the colour fade to end. */
async function showTheme(page: Page, theme: (typeof THEMES)[number]): Promise<void> {
  await setTheme(page, theme);
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => !(animation instanceof CSSTransition)),
  );
}

for (const theme of THEMES) {
  test(`the building blocks look as approved in the ${theme} theme`, async ({ page }) => {
    await showTheme(page, theme);
    // The shell's sticky top bar would be drawn over a tall section, and it shows the test admin's random
    // name, so it is hidden while the pictures are taken (a style tag would break the page's policy).
    await page.locator('header.sticky').evaluate((bar) => {
      if (bar instanceof HTMLElement) {
        bar.style.visibility = 'hidden';
      }
    });
    // Soft checks: one run compares every section, so a change shows all the pictures it moved at once.
    for (const title of SECTIONS) {
      const block = section(page, title);
      await block.scrollIntoViewIfNeeded();
      await expect
        .soft(block)
        .toHaveScreenshot(`${title.toLowerCase().replaceAll(' ', '-')}-${theme}.png`);
    }
  });

  test(`an open confirm dialog looks as approved in the ${theme} theme`, async ({ page }) => {
    await showTheme(page, theme);
    await page.getByRole('button', { name: 'Hide game' }).click();
    const dialog = page.getByRole('alertdialog', { name: "Hide 'Car Racing'?" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveScreenshot(`confirm-dialog-${theme}.png`);
  });
}
