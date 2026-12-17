/**
 * P2-AD-03: the media library and the media picker in a real browser, end to end. Images are uploaded
 * through the library's own upload widget (to storage, processed by the worker), described in the details
 * panel, and deleted while nothing uses them. A file a category uses lists that category and offers no
 * Delete. The media field of the gallery chooses a file through the picker. axe passes on the library, the
 * details panel and the picker.
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';
import { createTestCategory, deleteTestCategories } from './support/categories';
import { watchForViolations } from './support/csp-watch';
import { GALLERY_IS_REACHABLE, GALLERY_SKIP_REASON } from './support/gallery';
import { CLICK_EFFECT_TIMEOUT_MS, clickUntil, waitForHydration } from './support/hydration';
import { openLibrary, uniqueName, uploadInLibrary } from './support/media-library';

/** Creates a category whose icon is this file, through the API as the signed-in admin. */
async function createCategoryWithIcon(page: Page, iconMediaId: string): Promise<string> {
  const name = `Media test ${randomBytes(3).toString('hex')}`;
  await createTestCategory(page, { name, iconMediaId });
  return name;
}

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

test.afterEach(deleteTestCategories);

test('an uploaded image opens its details, takes a title and alt text, and shows in the grid', async ({
  page,
}) => {
  const violations = await watchForViolations(page);
  await openLibrary(page);
  const name = uniqueName('library');
  const title = `Red square ${name.slice(8, 16)}`;
  await uploadInLibrary(page, name);
  const details = page.getByRole('dialog', { name });
  await expect(details.getByRole('definition').filter({ hasText: name })).toBeVisible();
  await expect(details.getByText('96 × 96 px')).toBeVisible();

  await details.getByLabel('Title').fill(title);
  await details.getByLabel('Alt text').fill('A red square');
  await details.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('File details saved')).toBeVisible();
  await expect(page.getByRole('dialog', { name: title })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();

  await page.getByLabel('Search media').fill(name);
  const grid = page.getByRole('list', { name: 'Media files' });
  await expect(grid.getByRole('button')).toHaveCount(1);
  await expect(grid.getByRole('button', { name: `Open ${title}` })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`[?&]q=${name.replace('.', '\\.')}`));

  // The filters narrow the list; this PNG is not a GIF.
  await page.getByLabel('Type').selectOption('GIF');
  await expect(page.getByRole('heading', { name: 'No media match these filters' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByRole('heading', { name: 'No media match these filters' })).toBeHidden();

  // Opening it again shows the saved values.
  await page.getByLabel('Search media').fill(name);
  await grid.getByRole('button', { name: `Open ${title}` }).click();
  await expect(page.getByRole('dialog', { name: title }).getByLabel('Alt text')).toHaveValue(
    'A red square',
  );
  expect(await violations()).toEqual([]);
});

test('an unused image is deleted after a confirmation', async ({ page }) => {
  await openLibrary(page);
  const name = uniqueName('unused');
  const id = await uploadInLibrary(page, name);
  const details = page.getByRole('dialog', { name });
  await expect(details.getByText('Nothing uses this file.')).toBeVisible();
  await details.getByRole('button', { name: 'Delete file' }).click();
  const confirm = page.getByRole('alertdialog', { name: 'Delete this file?' });
  await confirm.getByRole('button', { name: 'Delete file' }).click();
  await expect(page.getByText('File deleted')).toBeVisible();
  await expect(page.getByRole('dialog', { name })).toBeHidden();

  await page.getByLabel('Search media').fill(name);
  await expect(page.getByRole('heading', { name: 'No media match these filters' })).toBeVisible();
  expect((await page.request.get(`/api/v1/admin/media/${id}`)).status()).toBe(404);
});

test('an image a category uses lists the category and cannot be deleted', async ({ page }) => {
  await openLibrary(page);
  const name = uniqueName('used');
  const id = await uploadInLibrary(page, name);
  const category = await createCategoryWithIcon(page, id);

  await openLibrary(page, `?q=${name}`);
  await page.getByRole('button', { name: `Open ${name}` }).click();
  const details = page.getByRole('dialog', { name });
  await expect(details.getByText(`Category “${category}”, icon`)).toBeVisible();
  await expect(
    details.getByText('A file in use cannot be deleted. Remove it from the places above first.'),
  ).toBeVisible();
  await expect(details.getByRole('button', { name: 'Delete file' })).toHaveCount(0);
});

test('the media field chooses a library image through the picker', async ({ page }) => {
  test.skip(!GALLERY_IS_REACHABLE, GALLERY_SKIP_REASON);
  await openLibrary(page);
  const name = uniqueName('picked');
  const id = await uploadInLibrary(page, name);

  await page.goto('/internal/gallery');
  const demo = page.locator('#media-picker-demo');
  const choose = demo.getByRole('button', { name: 'Choose Sample banner' });
  await waitForHydration(choose);
  const picker = page.getByRole('dialog', { name: 'Choose sample banner' });
  await clickUntil(choose, () => expect(picker).toBeVisible({ timeout: CLICK_EFFECT_TIMEOUT_MS }));
  await picker.getByLabel('Search media').fill(name);
  await picker.getByRole('button', { name: `Choose ${name}` }).click();
  await picker.getByRole('button', { name: 'Use this file' }).click();
  await expect(picker).toBeHidden();
  await expect(page.getByTestId('media-picker-value')).toHaveText(`Chosen: ${id}.`);
  await expect(demo.getByRole('button', { name: 'Change Sample banner' })).toBeFocused();
  await expect(demo.getByRole('button', { name: 'Remove Sample banner' })).toBeVisible();
});

test('the library, the details panel and the picker pass axe in both themes', async ({ page }) => {
  test.skip(!GALLERY_IS_REACHABLE, GALLERY_SKIP_REASON);
  const name = uniqueName('axe');
  for (const theme of ['dark', 'light']) {
    await page.addInitScript((value) => {
      localStorage.setItem('zappyo:admin-theme:v1', value);
    }, theme);
    await openLibrary(page);
    if (theme === 'dark') {
      await uploadInLibrary(page, name);
    } else {
      await page.getByLabel('Search media').fill(name);
      await page.getByRole('button', { name: `Open ${name}` }).click();
    }
    await expect(page.getByRole('dialog', { name }).getByText('Ready')).toBeVisible();
    // Opening the panel changes the address, and Next.js then swaps the page's <title>: a scan in that
    // moment finds none (WebKit, and Firefox in CI run 49849612543). Scan again until the swap is over; a
    // violation that lasts still fails.
    await expect(page).toHaveTitle(/Media/);
    await expect(async () => {
      const panel = await new AxeBuilder({ page }).analyze();
      expect(panel.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
    }).toPass({ timeout: 15_000 });
    await page.keyboard.press('Escape');
    await page.getByLabel('Search media').fill(name);
    await expect(page.getByRole('button', { name: `Open ${name}` })).toBeVisible();
    const library = await new AxeBuilder({ page }).analyze();
    expect(library.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);

    await page.goto('/internal/gallery');
    const choose = page.getByRole('button', { name: 'Choose Sample banner' });
    await waitForHydration(choose);
    const picker = page.getByRole('dialog', { name: 'Choose sample banner' });
    await clickUntil(choose, () =>
      expect(picker).toBeVisible({ timeout: CLICK_EFFECT_TIMEOUT_MS }),
    );
    await picker.getByLabel('Search media').fill(name);
    await expect(picker.getByRole('button', { name: `Choose ${name}` })).toBeVisible();
    const dialog = await new AxeBuilder({ page }).include('[role="dialog"]').analyze();
    expect(dialog.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  }
});
