/**
 * P2-AD-06: the category form in a real browser, against the real API. A category is created under a
 * parent with an icon from the media library and a description, shows in the tree under that parent, and
 * keeps a change after a reload. A slug another category uses shows on the slug field. axe passes on the
 * empty form and on a filled one.
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';
import { createTestCategory, deleteTestCategories, trackTestCategory } from './support/categories';
import { waitForHydration } from './support/hydration';
import { openLibrary, uniqueName, uploadInLibrary } from './support/media-library';
import { typeInEditor } from './support/rich-text-typing';

function suffix(): string {
  return randomBytes(3).toString('hex');
}

async function openNewForm(page: Page): Promise<void> {
  await page.goto('/categories/new');
  await expect(page.getByRole('heading', { level: 1, name: 'New category' })).toBeVisible();
  await waitForHydration(page.getByLabel('Name (required)'));
  // The parents load after the page.
  await expect(page.getByLabel('Parent')).toBeVisible();
}

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

test.afterEach(deleteTestCategories);

test('a category is created under a parent with an icon, shows in the tree, and keeps a change', async ({
  page,
}) => {
  test.slow();
  const parentName = `Parent ${suffix()}`;
  const parent = await createTestCategory(page, { name: parentName });
  const imageName = uniqueName('category-icon');
  await openLibrary(page);
  await uploadInLibrary(page, imageName);

  await openNewForm(page);
  const name = `Kart ${suffix()}`;
  await page.getByLabel('Name (required)').fill(name);
  await expect(page.getByLabel('Slug (required)')).toHaveValue(
    name.toLowerCase().replace(' ', '-'),
  );
  await page.getByLabel('Parent').selectOption({ label: parentName });

  await page.getByRole('button', { name: 'Choose Icon' }).click();
  const picker = page.getByRole('dialog', { name: 'Choose icon' });
  await picker.getByLabel('Search media').fill(imageName);
  await picker.getByRole('button', { name: `Choose ${imageName}` }).click();
  await picker.getByRole('button', { name: 'Use this file' }).click();
  await expect(picker).toBeHidden();
  await expect(page.getByRole('button', { name: 'Change Icon' })).toBeVisible();

  const description = page.getByRole('textbox', { name: 'Description', exact: true });
  await description.click();
  await typeInEditor(page, 'Small fast cars.');
  await page.getByRole('checkbox', { name: 'Featured' }).check();
  await page.getByRole('button', { name: 'Create category' }).click();

  await expect(page.getByText('Category created')).toBeVisible();
  await expect(page).toHaveURL(/\/categories\/[0-9a-f-]{36}$/u);
  trackTestCategory(page, new URL(page.url()).pathname.split('/').at(-1) ?? '');
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

  // In the tree, under its parent, featured.
  await page.goto('/categories');
  const tree = page.getByRole('list', { name: 'Categories' });
  const row = tree.getByRole('listitem').filter({ hasText: name });
  await expect(row).toHaveAttribute('data-depth', '1');
  await expect(row.getByText('Featured', { exact: true })).toBeVisible();
  const rows = await tree.getByRole('listitem').allTextContents();
  const parentIndex = rows.findIndex((text) => text.includes(parentName));
  expect(rows[parentIndex + 1]).toContain(name);

  // Edit from the row menu: a new name is kept after a reload, with the icon and description.
  await page.getByRole('button', { name: `Actions for ${name}` }).click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  const nameField = page.getByLabel('Name (required)');
  await expect(nameField).toHaveValue(name);
  await waitForHydration(nameField);
  await nameField.fill(`${name} Pro`);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Category saved')).toBeVisible();

  await page.reload();
  await expect(page.getByLabel('Name (required)')).toHaveValue(`${name} Pro`);
  await expect(page.getByRole('button', { name: 'Change Icon' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Description', exact: true })).toHaveText(
    'Small fast cars.',
  );
  await expect(page.getByLabel('Parent')).toHaveValue(parent.id);
});

test('a slug another category uses shows on the slug field', async ({ page }) => {
  const taken = await createTestCategory(page, { name: `Taken ${suffix()}` });
  await openNewForm(page);
  await page.getByLabel('Name (required)').fill(`Something ${suffix()}`);
  const slug = page.getByLabel('Slug (required)');
  await slug.fill(taken.slug);
  await page.getByRole('button', { name: 'Create category' }).click();
  await expect(page.getByText('Another category already uses this slug.')).toBeVisible();
  await expect(slug).toHaveAttribute('aria-invalid', 'true');
  await expect(page).toHaveURL(/\/categories\/new$/u);
});

test('the empty and the filled category forms pass axe', async ({ page }) => {
  await openNewForm(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  const category = await createTestCategory(page, { name: `Axe ${suffix()}` });
  await page.goto(`/categories/${category.id}`);
  await expect(page.getByLabel('Name (required)')).toHaveValue(/^Axe /u);
  await expect(page.getByLabel('Parent')).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
