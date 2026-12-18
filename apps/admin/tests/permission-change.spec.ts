/**
 * P8-AD-12: a permission taken away while an admin works. The admin holds a custom role with "View games"
 * and "Edit games" and has a game's Basic tab open; a Super Admin then takes "Edit games" out of the role.
 * The admin's next Save is refused by the API: the panel says "You are no longer allowed to do this.",
 * loads the session again, and the tab turns read only (no Save) without a manual reload.
 */
import { randomBytes } from 'node:crypto';

import type { Page } from '@playwright/test';
import { z } from 'zod';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { csrfToken } from './support/categories';
import { expect, test } from './support/fixtures';
import { createTestGame, deleteTestGames } from './support/games';
import { waitForHydration } from './support/hydration';
import { withDatabase } from './support/seeded-items';
import { ADMIN_TEST_ORIGIN } from './support/test-servers';

const RoleSchema = z.object({
  data: z.object({ id: z.string(), key: z.string(), updatedAt: z.string() }),
});
type TestRole = z.infer<typeof RoleSchema>['data'];

/** The roles each test made, to delete when it ends. */
const madeRoles: TestRole[] = [];

async function writeHeaders(page: Page): Promise<Record<string, string>> {
  return { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) };
}

/** Creates a custom role through the API as the signed-in Super Admin. */
async function createRole(page: Page, permissions: readonly string[]): Promise<TestRole> {
  const response = await page.request.post('/api/v1/admin/roles', {
    headers: await writeHeaders(page),
    data: {
      name: `E2E editors ${randomBytes(4).toString('hex')}`,
      description: 'Made by the permission change test; deleted when it ends.',
      permissions,
    },
  });
  expect(response.status()).toBe(201);
  const role = RoleSchema.parse(await response.json()).data;
  madeRoles.push(role);
  return role;
}

// The game first: it was made by the Super Admin's page.
test.afterEach(deleteTestGames);
test.afterEach(async ({ page }) => {
  for (const role of madeRoles.splice(0)) {
    await withDatabase(async (client) => {
      // A role someone holds cannot be deleted: the test admin gives it back first.
      await client.query('delete from admin_user_roles where role_id = $1', [role.id]);
    });
    const response = await page.request.delete(`/api/v1/admin/roles/${role.id}`, {
      headers: await writeHeaders(page),
    });
    expect(response.status()).toBe(204);
  }
});

test('a permission taken away mid-work: the next save says so and the Save button goes', async ({
  page,
  browser,
  signInAs,
}) => {
  // The Super Admin, in this test's own page.
  await signInAs({ roles: ['super-admin'] });
  const game = await createTestGame(page, `Permission Game ${randomBytes(3).toString('hex')}`, []);
  const role = await createRole(page, ['games.view', 'games.edit']);

  // The editor, in a browser of their own, opens the game's Basic tab and may save it.
  const editor = await createTestAdmin({ roles: [role.key] });
  const theirContext = await browser.newContext({ baseURL: ADMIN_TEST_ORIGIN });
  await signInThroughApi(theirContext, editor);
  const theirPage = await theirContext.newPage();
  await theirPage.goto(`/games/${game.id}/basic`);
  const form = theirPage.getByRole('form', { name: 'Basic' });
  await expect(form).toBeVisible();
  await waitForHydration(theirPage.getByRole('main'));
  await form.getByLabel('Short description').fill('Changed after the role lost Edit games.');
  const save = form.getByRole('button', { name: 'Save' });
  await expect(save).toBeEnabled();

  // The Super Admin takes "Edit games" out of the role while the tab is open.
  const changed = await page.request.patch(`/api/v1/admin/roles/${role.id}`, {
    headers: await writeHeaders(page),
    data: { permissions: ['games.view'], updatedAt: role.updatedAt },
  });
  expect(changed.status()).toBe(200);

  // The editor's next save is refused: one toast, and the session is read again.
  await save.click();
  await expect(
    theirPage.getByRole('alert').filter({ hasText: 'You are no longer allowed to do this.' }),
  ).toHaveCount(1);
  await expect(save).toHaveCount(0);
  await expect(form.getByLabel('Short description')).toHaveAttribute('readonly');
  // No manual reload happened: the change typed before the save is still in the box.
  await expect(form.getByLabel('Short description')).toHaveValue(
    'Changed after the role lost Edit games.',
  );
  await theirContext.close();
});
