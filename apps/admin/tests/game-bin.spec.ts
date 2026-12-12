/**
 * P2-AD-22: duplicate, the bin and restore in a real browser, against the real API. A game is copied from
 * its Publication tab and the copy opens. A game moved to the bin from the tab leaves the list and comes
 * back with Undo. In the bin a game is restored, and another is deleted forever only after its title is
 * typed. A game in the bin opens read only in the editor, with Restore. axe passes on the bin and on the
 * typed confirmation.
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';
import { csrfToken } from './support/categories';
import { createTestGame, deleteTestGames, readTestGame, trackTestGame } from './support/games';
import { waitForHydration } from './support/hydration';
import { ADMIN_TEST_ORIGIN } from './support/test-servers';

function suffix(): string {
  return randomBytes(3).toString('hex');
}

async function expectNoAxeViolations(page: Page): Promise<void> {
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
}

async function moveToBinThroughApi(page: Page, gameId: string): Promise<void> {
  const response = await page.request.delete(`/api/v1/admin/games/${gameId}`, {
    headers: { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) },
  });
  expect(response.status()).toBe(204);
}

async function openPublication(page: Page, gameId: string): Promise<void> {
  await page.goto(`/games/${gameId}/publication`);
  await waitForHydration(page.getByRole('region', { name: 'Copy or remove' }));
}

/** Opens a row's menu in the bin and picks an item. */
async function chooseInBin(page: Page, title: string, item: string): Promise<void> {
  await page.getByRole('button', { name: `Actions for ${title}` }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

test.afterEach(deleteTestGames);

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

test('Duplicate makes a draft copy and opens it', async ({ page }) => {
  const title = `Copied Game ${suffix()}`;
  const game = await createTestGame(page, title, []);
  await openPublication(page, game.id);

  await page.getByRole('button', { name: 'Duplicate' }).click();
  await expect(page.getByRole('heading', { level: 1, name: `${title} (copy)` })).toBeVisible();
  const copyId = /\/games\/([0-9a-f-]{36})/u.exec(page.url())?.[1] ?? '';
  expect(copyId).not.toBe(game.id);
  trackTestGame(page, copyId);
  const copy = await readTestGame(page, copyId);
  expect(copy.status).toBe('DRAFT');
  expect(copy.slug).toBe(`${game.slug}-copy`);
});

test('Move to bin leaves the list, and Undo brings the game back', async ({ page }) => {
  const title = `Binned Game ${suffix()}`;
  const game = await createTestGame(page, title, []);
  await openPublication(page, game.id);

  await page.getByRole('button', { name: 'Move to bin' }).click();
  const dialog = page.getByRole('alertdialog', { name: `Move '${title}' to the bin?` });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Move to bin' }).click();

  await expect(page).toHaveURL(/\/games$/u);
  const moved = page.getByRole('status').filter({ hasText: `'${title}' moved to the bin` });
  await expect(moved).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search by title, slug or game key' }).fill(title);
  await expect(page.getByRole('heading', { name: 'No games match these filters' })).toBeVisible();

  await moved.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('status').filter({ hasText: `'${title}' restored` })).toBeVisible();
  await expect(page.getByRole('link', { name: title })).toBeVisible();
  expect((await page.request.get(`/api/v1/admin/games/${game.id}`)).status()).toBe(200);
});

test('the bin restores one game and deletes another forever after its title is typed', async ({
  page,
}) => {
  const marker = suffix();
  const kept = await createTestGame(page, `Kept ${marker}`, []);
  const gone = await createTestGame(page, `Gone ${marker}`, []);
  await moveToBinThroughApi(page, kept.id);
  await moveToBinThroughApi(page, gone.id);

  await page.goto(`/games/trash?q=${marker}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Bin' })).toBeVisible();
  await expect(page.getByRole('link', { name: `Kept ${marker}` })).toBeVisible();
  await waitForHydration(page.getByRole('button', { name: `Actions for Kept ${marker}` }));
  await expectNoAxeViolations(page);

  await chooseInBin(page, `Kept ${marker}`, 'Restore');
  await expect(
    page.getByRole('status').filter({ hasText: `'Kept ${marker}' restored` }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: `Kept ${marker}` })).toBeHidden();

  await chooseInBin(page, `Gone ${marker}`, 'Delete forever');
  const dialog = page.getByRole('alertdialog', { name: `Delete 'Gone ${marker}' forever?` });
  const confirm = dialog.getByRole('button', { name: 'Delete forever' });
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel(`Type "Gone ${marker}" to confirm`).fill(`gone ${marker}`);
  await expect(confirm).toBeDisabled();
  await expectNoAxeViolations(page);
  await dialog.getByLabel(`Type "Gone ${marker}" to confirm`).fill(`Gone ${marker}`);
  await confirm.click();

  await expect(
    page.getByRole('status').filter({ hasText: `'Gone ${marker}' deleted forever` }),
  ).toBeVisible();
  await expect(page.getByText('The bin is empty')).toBeHidden();
  expect((await page.request.get(`/api/v1/admin/games/${gone.id}`)).status()).toBe(404);
  expect((await readTestGame(page, kept.id)).status).toBe('DRAFT');
});

test('a game in the bin opens read only, with Restore', async ({ page }) => {
  const title = `Read Only ${suffix()}`;
  const game = await createTestGame(page, title, []);
  await moveToBinThroughApi(page, game.id);

  await page.goto(`/games/${game.id}/basic`);
  await expect(
    page.getByText('This game is in the bin, so it cannot be changed. Restore it first.'),
  ).toBeVisible();
  const restore = page.getByRole('button', { name: 'Restore' });
  await waitForHydration(restore);
  await restore.click();
  await expect(page.getByRole('status').filter({ hasText: `'${title}' restored` })).toBeVisible();
  await expect(page.getByText(/is in the bin/u)).toBeHidden();
  await expect(page.getByRole('button', { name: 'Save' })).toBeVisible();
});
