/**
 * P1-AD-16: the form building blocks in a real browser, on the sample game form of the development-only
 * gallery. Ctrl/Cmd + S saves; a server field error lands on its field; 409 STALE_UPDATE opens the
 * stale-update dialog; the unsaved-changes guard asks before a link throws changes away; axe finds
 * nothing in either theme.
 */
import { expect, test, type Page } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';
import { waitForHydration } from './support/hydration';
import { GALLERY_IS_REACHABLE, GALLERY_SKIP_REASON } from './support/gallery';

test.skip(!GALLERY_IS_REACHABLE, GALLERY_SKIP_REASON);

async function settle(page: Page): Promise<void> {
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => !(animation instanceof CSSTransition)),
  );
}

async function expectNoAxeViolations(page: Page, within: string): Promise<void> {
  const results = await new AxeBuilder({ page }).include(within).analyze();
  expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
}

function sampleForm(page: Page) {
  return page.getByRole('form', { name: 'Sample game' });
}

/** Types a title, waits until the form has noticed, then picks the answer. */
async function changeTitleAndPretend(page: Page, title: string, answer: string): Promise<void> {
  const form = sampleForm(page);
  await form.getByLabel('Title (required)').fill(title);
  await expect(form.getByText('Unsaved changes')).toBeVisible();
  const server = page.getByLabel('The pretend server');
  await server.selectOption({ label: answer });
  await expect(server.locator('option:checked')).toHaveText(answer);
}

test.beforeEach(async ({ context, page }) => {
  await signInThroughApi(context, await createTestAdmin());
  await page.goto('/internal/gallery');
  await expect(sampleForm(page)).toBeVisible();
  await waitForHydration(sampleForm(page).getByLabel('Title (required)'));
});

test('Ctrl + S saves, and Save stays off until something changes', async ({ page }) => {
  const form = sampleForm(page);
  const save = form.getByRole('button', { name: 'Save game' });
  await expect(save).toBeDisabled();

  await form.getByLabel('Title (required)').fill('Car Racing 3D');
  await expect(form.getByLabel('Address')).toHaveValue('car-racing-3d');
  await expect(form.getByText('Unsaved changes')).toBeVisible();

  await page.keyboard.press('Control+s');
  await expect(page.getByRole('status').filter({ hasText: 'Game saved' })).toBeVisible();
  await expect(save).toBeDisabled();
  await expect(form.getByText('Unsaved changes')).toBeHidden();
});

test('a field error shows when the field is left, and a server field error lands on its field', async ({
  page,
}) => {
  const form = sampleForm(page);
  const title = form.getByLabel('Title (required)');
  await title.fill('x');
  await title.fill('');
  await title.blur();
  await expect(form.getByText('Enter a title.')).toBeVisible();
  await expect(title).toHaveAttribute('aria-invalid', 'true');

  await changeTitleAndPretend(page, 'Car Racing', 'Refuses the title');
  await form.getByRole('button', { name: 'Save game' }).click();
  await expect(form.getByText('A game with this title already exists.')).toBeVisible();
  await expect(title).toBeFocused();
});

test('another failure shows a banner with the request id', async ({ page }) => {
  const form = sampleForm(page);
  await changeTitleAndPretend(page, 'Car Racing', 'Fails');
  await form.getByRole('button', { name: 'Save game' }).click();
  const banner = form.getByRole('alert');
  await expect(banner).toContainText('Something went wrong on our side.');
  await expect(banner).toContainText('req-gallery-form');
});

test('a stale update opens the dialog, which loads the latest version', async ({ page }) => {
  const form = sampleForm(page);
  await changeTitleAndPretend(page, 'Speed Kart', 'Someone else saved first');
  await form.getByRole('button', { name: 'Save game' }).click();

  const dialog = page.getByRole('alertdialog', {
    name: 'Someone else saved this while you were editing',
  });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('Speed Kart');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();

  await settle(page);
  await expectNoAxeViolations(page, '[role=alertdialog]');

  await dialog.getByRole('button', { name: 'Load the latest version' }).click();
  await expect(dialog).toBeHidden();
  await expect(form.getByLabel('Title (required)')).toHaveValue('Car Racing');
});

test('the unsaved-changes guard asks before a link throws changes away', async ({ page }) => {
  const form = sampleForm(page);
  await form.getByLabel('Title (required)').fill('Car Racing');
  const dashboard = page.getByRole('navigation', { name: 'Main' }).getByRole('link', {
    name: 'Dashboard',
  });

  const refused = page.waitForEvent('dialog');
  const click = dashboard.click();
  const question = await refused;
  expect(question.message()).toBe('You have unsaved changes. Leave this page and lose them?');
  await question.dismiss();
  await click;
  await expect(page).toHaveURL(/\/internal\/gallery$/);
  await expect(form.getByLabel('Title (required)')).toHaveValue('Car Racing');

  page.once('dialog', (dialog) => void dialog.accept());
  await dashboard.click();
  await expect(page).toHaveURL(/\/$/);
});

test('the form passes axe in both themes, with errors showing', async ({ page }) => {
  const form = sampleForm(page);
  const title = form.getByLabel('Title (required)');
  await title.fill('x');
  await title.fill('');
  await title.blur();
  await expect(form.getByText('Enter a title.')).toBeVisible();
  for (const theme of ['dark', 'light']) {
    await page.evaluate((name) => {
      document.documentElement.dataset.theme = name;
    }, theme);
    await settle(page);
    await expectNoAxeViolations(page, 'form[aria-label="Sample game"]');
  }
});
