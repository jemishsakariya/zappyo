/**
 * P8-AD-11: the bin of pages and blog posts in a real browser, against the real API. A page moved to the
 * bin from its row leaves the list and comes back as a draft with Undo. A post moved to the bin from its
 * editor is restored from `/blog/posts/trash`. axe passes on the bin and on the Restore dialog. The test
 * pages and posts stay in the database (in the bin or as drafts), each with a slug of its own: the API has
 * no hard delete for them.
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';
import { z } from 'zod';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';
import { csrfToken } from './support/categories';
import { waitForHydration } from './support/hydration';
import { ADMIN_TEST_ORIGIN } from './support/test-servers';

const CreatedSchema = z.object({ data: z.object({ id: z.string() }) });
const ItemSchema = z.object({ data: z.object({ status: z.string() }) });

function suffix(): string {
  return randomBytes(3).toString('hex');
}

async function expectNoAxeViolations(page: Page): Promise<void> {
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
}

/** Makes a draft page or post through the API, as the signed-in admin. */
async function createThroughApi(
  page: Page,
  path: '/api/v1/admin/pages' | '/api/v1/admin/blog/posts',
  title: string,
): Promise<string> {
  const response = await page.request.post(path, {
    headers: { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) },
    data: { title, contentHtml: '<p>A test text.</p>' },
  });
  expect(response.status(), await response.text()).toBe(201);
  return CreatedSchema.parse(await response.json()).data.id;
}

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

test('a page moved to the bin from the list comes back as a draft with Undo', async ({ page }) => {
  const title = `Binned Page ${suffix()}`;
  const pageId = await createThroughApi(page, '/api/v1/admin/pages', title);
  await page.goto(`/pages?q=${encodeURIComponent(title)}`);
  await waitForHydration(page.getByRole('button', { name: `Actions for ${title}` }));

  await page.getByRole('button', { name: `Actions for ${title}` }).click();
  await page.getByRole('menuitem', { name: 'Move to bin' }).click();
  const dialog = page.getByRole('alertdialog', { name: `Move '${title}' to the bin?` });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Move page to bin' }).click();

  const moved = page.getByRole('status').filter({ hasText: `'${title}' moved to the bin` });
  await expect(moved).toBeVisible();
  await expect(page.getByRole('heading', { name: 'No pages match these filters' })).toBeVisible();
  expect((await page.request.get(`/api/v1/admin/pages/${pageId}`)).status()).toBe(404);

  await moved.getByRole('button', { name: 'Undo' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: `'${title}' restored as a draft` }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: title })).toBeVisible();
  const restored = await page.request.get(`/api/v1/admin/pages/${pageId}`);
  expect(restored.status()).toBe(200);
  expect(ItemSchema.parse(await restored.json()).data.status).toBe('DRAFT');
});

test('a post moved to the bin from its editor is restored from the bin', async ({ page }) => {
  const marker = suffix();
  const title = `Binned Post ${marker}`;
  const postId = await createThroughApi(page, '/api/v1/admin/blog/posts', title);
  await page.goto(`/blog/posts/${postId}`);
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await waitForHydration(page.getByRole('button', { name: 'Move to bin' }));

  await page.getByRole('button', { name: 'Move to bin' }).click();
  const moveDialog = page.getByRole('alertdialog', { name: `Move '${title}' to the bin?` });
  await moveDialog.getByRole('button', { name: 'Move post to bin' }).click();
  await expect(page).toHaveURL(/\/blog\/posts$/u);
  await expect(
    page.getByRole('status').filter({ hasText: `'${title}' moved to the bin` }),
  ).toBeVisible();

  await page.getByRole('link', { name: 'Bin' }).click();
  await expect(page).toHaveURL(/\/blog\/posts\/trash$/u);
  await page.getByRole('searchbox', { name: 'Search by title or slug' }).fill(marker);
  await expect(page.getByText(title, { exact: true })).toBeVisible();
  await waitForHydration(page.getByRole('button', { name: `Actions for ${title}` }));
  await expectNoAxeViolations(page);

  await page.getByRole('button', { name: `Actions for ${title}` }).click();
  await page.getByRole('menuitem', { name: 'Restore' }).click();
  const restoreDialog = page.getByRole('alertdialog', { name: `Restore '${title}'?` });
  await expect(restoreDialog).toBeVisible();
  await expectNoAxeViolations(page);
  await restoreDialog.getByRole('button', { name: 'Restore post' }).click();

  await expect(
    page.getByRole('status').filter({ hasText: `'${title}' restored as a draft` }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'No blog posts in the bin match these filters' }),
  ).toBeVisible();
  const restored = await page.request.get(`/api/v1/admin/blog/posts/${postId}`);
  expect(restored.status()).toBe(200);
  expect(ItemSchema.parse(await restored.json()).data.status).toBe('DRAFT');
});
