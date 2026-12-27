/**
 * P1-AD-15: the DataTable and its URL state in a real browser, on the gallery's sample games. Sorting,
 * paging, search and filters change the URL; Back returns to the earlier view; the row menu and the bulk
 * bar work from the keyboard; the sticky header never covers a row; a phone gets stacked cards; axe
 * passes in both themes.
 */
import { expect, test, type Page } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';
import { GALLERY_IS_REACHABLE, GALLERY_SKIP_REASON } from './support/gallery';

test.skip(!GALLERY_IS_REACHABLE, GALLERY_SKIP_REASON);

const table = (page: Page) => page.getByRole('table', { name: 'Sample games' });

/** Ticks a row's checkbox from the keyboard (row 1 is the first row under the header). */
async function selectRow(page: Page, row: number): Promise<void> {
  const box = table(page).getByRole('checkbox').nth(row);
  await box.focus();
  await page.keyboard.press('Space');
  await expect(box).toBeChecked();
}

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

test('sorting, paging, search and filters live in the URL, and Back returns', async ({ page }) => {
  await page.goto('/internal/gallery');
  await expect(table(page).getByRole('row')).toHaveCount(25);
  await expect(page.getByRole('navigation', { name: 'Pagination' })).toContainText('1–24 of 60');

  await table(page).getByRole('button', { name: 'Title' }).click();
  await expect(page).toHaveURL('/internal/gallery?sort=title');
  await expect(table(page).getByRole('row').nth(1)).toContainText('Block Drop 1');

  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page).toHaveURL('/internal/gallery?page=2&sort=title');
  await expect(page.getByRole('navigation', { name: 'Pagination' })).toContainText('25–48 of 60');

  await page.getByLabel('Status', { exact: true }).selectOption('HIDDEN');
  await expect(page).toHaveURL('/internal/gallery?sort=title&status=HIDDEN');
  await page.getByLabel('Search sample games').fill('car');
  await expect(page).toHaveURL('/internal/gallery?q=car&sort=title&status=HIDDEN');
  // Car Racing games that are hidden: 5 of the 60.
  await expect(table(page).getByRole('row')).toHaveCount(1 + 5);

  // Filters and search replaced the history entry; Back goes to the page before them.
  await page.goBack();
  await expect(page).toHaveURL('/internal/gallery?sort=title');
  await expect(page.getByLabel('Search sample games')).toHaveValue('');
  await page.goForward();
  await expect(page).toHaveURL('/internal/gallery?q=car&sort=title&status=HIDDEN');

  await page.getByRole('button', { name: 'Clear all' }).click();
  await expect(page).toHaveURL('/internal/gallery?sort=title');
});

test('the row menu works from the keyboard and asks before a destructive action', async ({
  page,
}) => {
  await page.goto('/internal/gallery?sort=title');
  const menuButton = page.getByRole('button', { name: 'Actions for Block Drop 1', exact: true });
  await menuButton.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'Open' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'Duplicate' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'Delete' })).toBeFocused();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('alertdialog', { name: "Delete 'Block Drop 1'?" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Delete game' }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole('status').filter({ hasText: 'Block Drop 1 moved to Trash' }),
  ).toBeVisible();
  await expect(menuButton).toBeFocused();
  // Nothing is left blocking the page after the menu and the dialog.
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page).toHaveURL('/internal/gallery?page=2&sort=title');
});

test('selecting rows shows the bulk bar; a bulk delete asks first', async ({ page }) => {
  await page.goto('/internal/gallery');
  await selectRow(page, 1);
  await selectRow(page, 2);
  const bar = page.getByRole('region', { name: 'Bulk actions' });
  await expect(bar).toContainText('2 selected');
  await bar.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete games' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: '2 games moved to Trash' }),
  ).toBeVisible();
  await expect(bar).toBeHidden();
});

test('the sticky header never covers the first row, at the top or scrolled', async ({ page }) => {
  await page.goto('/internal/gallery');
  const header = table(page).locator('thead');
  const firstLink = table(page).locator('tbody tr').first().getByRole('link');
  await expect(firstLink).toBeVisible();
  // A trial click fails when another element (the header) would receive it.
  await firstLink.click({ trial: true, timeout: 2000 });
  const below = async (): Promise<boolean> => {
    const [head, link] = await Promise.all([header.boundingBox(), firstLink.boundingBox()]);
    return head !== null && link !== null && link.y >= head.y + head.height;
  };
  expect(await below()).toBe(true);

  // Scrolled past the top bar, the header sticks under it instead of leaving with the table. The wheel
  // goes as far as the header is from the top of the window, wherever this browser left the table.
  await table(page).locator('tbody tr').nth(10).scrollIntoViewIfNeeded();
  const headerTop = (await header.boundingBox())?.y ?? 0;
  await page.mouse.wheel(0, headerTop);
  await expect.poll(async () => (await header.boundingBox())?.y ?? -1, { timeout: 2000 }).toBe(56);
});

test('a phone gets stacked cards and nothing scrolls sideways', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/internal/gallery');
  const cards = page.getByRole('list', { name: 'Sample games' });
  await expect(cards.getByRole('listitem')).toHaveCount(24);
  await expect(table(page)).toHaveCount(0);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
});

test('the table passes axe in both themes, with rows selected', async ({ page }) => {
  for (const theme of ['dark', 'light']) {
    await page.addInitScript((name) => {
      localStorage.setItem('zappyo:admin-theme:v1', name);
    }, theme);
    await page.goto('/internal/gallery?status=PUBLISHED');
    await selectRow(page, 1);
    await expect(page.getByRole('region', { name: 'Bulk actions' })).toBeVisible();
    const results = await new AxeBuilder({ page }).include('main').analyze();
    expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  }
});

test('the row menu ends as far from the right edge as the checkbox starts from the left', async ({
  page,
}) => {
  await page.goto('/internal/gallery');
  const row = table(page).getByRole('row').nth(1);
  const edges = await row.evaluate((node) => {
    const rowBox = node.getBoundingClientRect();
    const box = node.querySelector('input[type="checkbox"]')?.getBoundingClientRect();
    const menu = node.querySelector('td:last-child button')?.getBoundingClientRect();
    return { left: (box?.left ?? 0) - rowBox.left, right: rowBox.right - (menu?.right ?? 0) };
  });
  expect(edges).toEqual({ left: 16, right: 16 });
});

test('a dropdown opens a list in our look, and Esc closes only the list', async ({ page }) => {
  await page.goto('/internal/gallery');
  await expect(table(page)).toBeVisible();
  const size = page.getByRole('navigation', { name: 'Pagination' }).getByLabel('Rows per page');
  test.skip(
    !(await page.evaluate(() => CSS.supports('appearance: base-select'))),
    'This browser draws its own list (FE-0038).',
  );
  await size.click();
  const option = size.getByRole('option', { name: '48' });
  await expect(option).toBeVisible();
  const look = await size.evaluate((node) => {
    const list = getComputedStyle(node, '::picker(select)');
    const surface = document.createElement('i');
    surface.style.backgroundColor = 'var(--surf)';
    document.body.append(surface);
    const expected = getComputedStyle(surface).backgroundColor;
    surface.remove();
    return { isSurface: list.backgroundColor === expected, radius: list.borderTopLeftRadius };
  });
  expect(look).toEqual({ isSurface: true, radius: '16px' });
  await page.keyboard.press('Escape');
  await expect(option).toBeHidden();
  await expect(page).toHaveURL('/internal/gallery');

  await size.click();
  await option.click();
  await expect(page).toHaveURL(/pageSize=48/);
});
