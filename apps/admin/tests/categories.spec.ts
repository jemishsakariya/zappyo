/**
 * P2-AD-05: the categories tree in a real browser, against the real API. Each test makes its own parent
 * category with three children (other tests share the database), moves them with the keyboard and the row
 * menu, and checks that the moves are still there after a reload. Hiding and featuring a category show on
 * its row and survive a reload too. axe passes on the tree.
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';
import { z } from 'zod';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';
import { waitForHydration } from './support/hydration';
import { ADMIN_TEST_ORIGIN } from './support/test-servers';

const CreatedSchema = z.object({ data: z.object({ id: z.string() }) });

/** A test's own categories: a top-level parent, an optional group under it, and three children. */
type Family = { parent: string; group: string | null; children: [string, string, string] };

/**
 * Creates a top-level category with three children under it (under a group in between, with `withGroup`),
 * through the API as the signed-in admin. Moves stay inside the family: other tests add top-level
 * categories at the same time, and an order of the top level would be out of date.
 */
async function createFamily(page: Page, { withGroup = false } = {}): Promise<Family> {
  const session = z
    .object({ data: z.object({ csrfToken: z.string() }) })
    .parse(await (await page.request.get('/api/v1/admin/auth/session')).json());
  const suffix = randomBytes(3).toString('hex');
  async function create(name: string, parentId: string | null): Promise<string> {
    const response = await page.request.post('/api/v1/admin/categories', {
      headers: { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': session.data.csrfToken },
      data: { name, parentId },
    });
    expect(response.status()).toBe(201);
    return CreatedSchema.parse(await response.json()).data.id;
  }
  const parent = `Tree ${suffix}`;
  const parentId = await create(parent, null);
  const group = withGroup ? `Group ${suffix}` : null;
  const childrenParentId = group === null ? parentId : await create(group, parentId);
  const children: Family['children'] = [`Alpha ${suffix}`, `Beta ${suffix}`, `Gamma ${suffix}`];
  for (const child of children) {
    await create(child, childrenParentId);
  }
  return { parent, group, children };
}

const tree = (page: Page) => page.getByRole('list', { name: 'Categories' });

/** The rows of this family, in order, as "-" per level and the name. Other tests' rows are left out. */
async function familyRows(page: Page, family: Family): Promise<string[]> {
  const names = new Set([family.parent, family.group ?? '', ...family.children]);
  const rows = await tree(page)
    .getByRole('listitem')
    .evaluateAll((items) =>
      items.map((item) => ({
        name: (
          item.querySelector('button[aria-label^="Move "]')?.getAttribute('aria-label') ?? ''
        ).replace(/^Move /u, ''),
        depth: Number(item.getAttribute('data-depth') ?? '0'),
      })),
    );
  return rows
    .filter((row) => names.has(row.name))
    .map((row) => `${'-'.repeat(row.depth)}${row.name}`);
}

async function openTree(page: Page): Promise<void> {
  await page.goto('/categories');
  await expect(page.getByRole('heading', { level: 1, name: 'Categories' })).toBeVisible();
  await expect(tree(page)).toBeVisible();
  await waitForHydration(tree(page));
}

/** Runs `move` and waits for its order to be saved: the `PUT …/categories/order` answer and the toast. */
async function saveMove(page: Page, move: () => Promise<void>): Promise<void> {
  const saved = page.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' &&
      new URL(response.url()).pathname === '/api/v1/admin/categories/order',
  );
  await move();
  expect((await saved).status()).toBe(200);
  await expect(page.getByRole('status').getByText('Order saved').first()).toBeVisible();
}

/** Picks up the row by its grip, presses `key`, and drops it. */
async function moveWithKeys(page: Page, name: string, key: string): Promise<void> {
  await page.getByRole('button', { name: `Move ${name}` }).focus();
  await page.keyboard.press('Space');
  await page.keyboard.press(key);
  await page.keyboard.press('Space');
}

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

test('reordering and nesting with the keyboard save, and survive a reload', async ({ page }) => {
  const family = await createFamily(page);
  const [alpha, beta, gamma] = family.children;
  await openTree(page);
  expect(await familyRows(page, family)).toEqual([
    family.parent,
    `-${alpha}`,
    `-${beta}`,
    `-${gamma}`,
  ]);

  // Gamma up one place, among its siblings.
  await saveMove(page, () => moveWithKeys(page, gamma, 'ArrowUp'));
  expect(await familyRows(page, family)).toEqual([
    family.parent,
    `-${alpha}`,
    `-${gamma}`,
    `-${beta}`,
  ]);

  // Beta under Gamma, the row above it: the third level.
  await saveMove(page, () => moveWithKeys(page, beta, 'ArrowRight'));

  await page.reload();
  await openTree(page);
  expect(await familyRows(page, family)).toEqual([
    family.parent,
    `-${alpha}`,
    `-${gamma}`,
    `--${beta}`,
  ]);
});

test('the row menu moves a category out a level, hides it and features it', async ({ page }) => {
  const family = await createFamily(page, { withGroup: true });
  const [alpha, beta, gamma] = family.children;
  const group = family.group ?? '';
  await openTree(page);
  expect(await familyRows(page, family)).toEqual([
    family.parent,
    `-${group}`,
    `--${alpha}`,
    `--${beta}`,
    `--${gamma}`,
  ]);

  await saveMove(page, async () => {
    await page.getByRole('button', { name: `Actions for ${beta}` }).click();
    await page.getByRole('menuitem', { name: 'Move out one level' }).click();
  });

  const betaRow = tree(page).getByRole('listitem').filter({ hasText: beta });
  await page.getByRole('button', { name: `Actions for ${beta}` }).click();
  await page.getByRole('menuitem', { name: 'Hide' }).click();
  await expect(page.getByText(`${beta} is hidden from the website`)).toBeVisible();
  await expect(betaRow.getByText('Hidden', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: `Actions for ${beta}` }).click();
  await page.getByRole('menuitem', { name: 'Feature', exact: true }).click();
  await expect(page.getByText(`${beta} is featured`)).toBeVisible();

  await page.reload();
  await openTree(page);
  // Out of the group: after it and its remaining children, one level up.
  expect(await familyRows(page, family)).toEqual([
    family.parent,
    `-${group}`,
    `--${alpha}`,
    `--${gamma}`,
    `-${beta}`,
  ]);
  await expect(betaRow.getByText('Hidden', { exact: true })).toBeVisible();
  await expect(betaRow.getByText('Featured', { exact: true })).toBeVisible();
});

test('the categories tree passes axe', async ({ page }) => {
  await createFamily(page);
  await openTree(page);
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});
