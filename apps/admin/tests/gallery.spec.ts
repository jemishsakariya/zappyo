/**
 * P1-AD-13: the feedback building blocks in a real browser, on the development-only gallery. Toasts show
 * and leave, an error toast keeps its request id; the confirm dialog traps focus, enforces typed
 * confirmation, shows a refusal and returns focus to its opener; every status badge shows (P1-AD-14);
 * the notes thread and the status timeline work from the keyboard (P6-AD-01); axe finds nothing in either
 * theme.
 */
import { expect, test, type Page } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';
import { waitForHydration } from './support/hydration';
import { GALLERY_IS_REACHABLE, GALLERY_SKIP_REASON } from './support/gallery';

test.skip(!GALLERY_IS_REACHABLE, GALLERY_SKIP_REASON);

async function expectNoAxeViolations(page: Page, within?: string): Promise<void> {
  const builder = new AxeBuilder({ page });
  const results = await (within === undefined ? builder : builder.include(within)).analyze();
  expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
}

test.beforeEach(async ({ context, page }) => {
  await signInThroughApi(context, await createTestAdmin());
  await page.goto('/internal/gallery');
  await expect(page.getByRole('heading', { level: 1, name: 'Building blocks' })).toBeVisible();
});

test('a success toast is announced and an error toast keeps the request id', async ({ page }) => {
  await page.getByRole('button', { name: 'Success toast' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Category saved' })).toBeVisible();

  await page.getByRole('button', { name: 'Error toast' }).click();
  const alert = page.getByRole('alert').filter({ hasText: 'still has 12 games' });
  await expect(alert).toBeVisible();
  await alert.getByRole('button', { name: 'Details' }).click();
  await expect(alert).toContainText('Request id: req-gallery-0001');
  await alert.getByRole('button', { name: 'Close' }).click();
  await expect(alert).toBeHidden();
});

test('the confirm dialog keeps focus inside, runs the action and returns focus', async ({
  page,
}) => {
  const opener = page.getByRole('button', { name: 'Hide game' });
  await opener.click();
  const dialog = page.getByRole('alertdialog', { name: "Hide 'Car Racing'?" });
  await expect(dialog).toBeVisible();
  for (let step = 0; step < 4; step += 1) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  }
  await dialog.getByRole('button', { name: 'Hide game' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Car Racing is hidden.')).toBeVisible();
  await expect(opener).toBeFocused();
});

test('typed confirmation is enforced', async ({ page }) => {
  await page.getByRole('button', { name: 'Delete permanently' }).click();
  const dialog = page.getByRole('alertdialog');
  const confirm = dialog.getByRole('button', { name: 'Delete game' });
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel('Type "Car Racing" to confirm').fill('Car');
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel('Type "Car Racing" to confirm').fill('Car Racing');
  await confirm.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('status').filter({ hasText: 'Game deleted' })).toBeVisible();
});

test('a refused action shows the reason and the dialog stays open', async ({ page }) => {
  await page.getByRole('button', { name: 'Delete category' }).click();
  const dialog = page.getByRole('alertdialog');
  await dialog.getByRole('button', { name: 'Delete category' }).click();
  await expect(dialog.getByRole('alert')).toHaveText(
    'This category still has 12 games. Move them to another category first.',
  );
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('the error state retries and shows the request id', async ({ page }) => {
  await expect(page.getByText('Request id: req-gallery-0001').first()).toBeVisible();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Tried again 1 times.')).toBeVisible();
});

test('every status badge shows its label', async ({ page }) => {
  for (const label of [
    'In review',
    'Needs review',
    'Awaiting email check',
    'Unpublished',
    'Invited',
  ]) {
    await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
  }
  await expect(page.getByText('Active', { exact: true }).first()).toBeVisible();
});

test('a note is added from the keyboard, shown as text, and given back when the save fails', async ({
  page,
}) => {
  const notes = page.getByRole('list', { name: 'Internal notes' });
  await expect(notes).toContainText('The <b>pause</b> button is hard to reach.');
  await expect(notes.locator('b')).toHaveCount(0);

  const box = page.getByRole('textbox', { name: 'Add a note' });
  const addNote = page.getByRole('button', { name: 'Add note' });
  // Before hydration the button would submit the form the browser's way and reload the page.
  await waitForHydration(addNote);
  await addNote.click();
  await expect(page.getByText('Write the note first.')).toBeVisible();
  await expect(box).toBeFocused();

  await box.pressSequentially('Checked the <i>credits</i>.');
  await page.keyboard.press('Control+Enter');
  await expect(notes.getByRole('listitem').last()).toContainText('Checked the <i>credits</i>.');
  await expect(notes.getByRole('listitem').last()).not.toContainText('Adding…');
  await expect(box).toHaveValue('');

  await page.getByRole('button', { name: 'Fail the next note' }).click();
  await box.fill('This one fails.');
  await page.getByRole('button', { name: 'Add note' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'req-gallery-note' })).toBeVisible();
  await expect(box).toHaveValue('This one fails.');
  await expect(notes.getByRole('listitem')).toHaveCount(2);

  const history = page.getByRole('list', { name: 'Status history' });
  await expect(history.getByRole('listitem').first()).toContainText('Changes requested');
  await expect(history.getByRole('listitem').last()).toContainText('Awaiting email check');
});

test('the gallery and an open confirm dialog pass axe in both themes', async ({ page }) => {
  for (const theme of ['dark', 'light']) {
    await page.evaluate((name) => {
      document.documentElement.dataset.theme = name;
    }, theme);
    await page.waitForFunction(() =>
      document.getAnimations().every((animation) => !(animation instanceof CSSTransition)),
    );
    await expectNoAxeViolations(page);

    await page.getByRole('button', { name: 'Delete permanently' }).click();
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await page.waitForFunction(() =>
      document.getAnimations().every((animation) => !(animation instanceof CSSTransition)),
    );
    await expectNoAxeViolations(page, '[role=alertdialog]');
    await page.keyboard.press('Escape');
  }
});
