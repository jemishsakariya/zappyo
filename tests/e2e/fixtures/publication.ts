/**
 * Publishing in the end-to-end scenarios: a game given every publish requirement through the API, the
 * Publication tab's status actions, and what the public game resource (what the website's game page
 * reads) answers for it.
 */
import { expect, type Locator, type Page } from '@playwright/test';
import { createTestCategory, deleteTestCategories } from '@admin-tests/categories';
import { fillPublishRequirements, makeTestGameReady, missingForPublish } from '@admin-tests/games';
import { waitForHydration } from '@admin-tests/hydration';
import { openLibrary, uniqueName, uploadInLibrary } from '@admin-tests/media-library';

import { API_TEST_URL } from './admin-accounts';

export {
  createTestCategory,
  deleteTestCategories,
  fillPublishRequirements,
  makeTestGameReady,
  missingForPublish,
};

/** Uploads an image through the media library, for the game's icon and thumbnail. */
export async function uploadGameImage(page: Page): Promise<string> {
  await openLibrary(page);
  return uploadInLibrary(page, uniqueName('scenario-icon'));
}

export const statusActions = (page: Page): Locator =>
  page.getByRole('group', { name: 'Status actions' });

export const requiredLines = (page: Page): Locator =>
  page
    .getByRole('region', { name: 'Publish checklist' })
    .getByRole('list', { name: 'Required to publish' })
    .getByRole('listitem');

export async function openPublication(page: Page, gameId: string): Promise<void> {
  await page.goto(`/games/${gameId}/publication`);
  await expect(requiredLines(page).first()).toBeVisible();
  await waitForHydration(statusActions(page));
}

/** Clicks a status action and confirms its dialog, which names the game. */
export async function confirmStatusAction(
  page: Page,
  action: string,
  dialogTitle: string,
  confirmLabel: string,
): Promise<void> {
  await statusActions(page).getByRole('button', { name: action, exact: true }).click();
  const dialog = page.getByRole('alertdialog', { name: dialogTitle });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: confirmLabel, exact: true }).click();
  await expect(dialog).toBeHidden();
}

/** The HTTP status of the public game resource for this slug: 200 while published, 404 otherwise. */
export async function publicGameStatus(slug: string): Promise<number> {
  const response = await fetch(`${API_TEST_URL}/v1/games/${encodeURIComponent(slug)}`);
  return response.status;
}
