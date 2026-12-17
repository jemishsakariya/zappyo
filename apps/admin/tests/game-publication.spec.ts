/**
 * P2-AD-21: the game editor's Publication tab in a real browser, against the real API. A new game's
 * checklist links each missing line to its tab and keeps Publish off. A ready game is published, hidden,
 * scheduled, its schedule cancelled, archived, disabled and enabled, each through its confirm; the status
 * in the header follows. A game that stops being ready while the tab is open is refused by the server, and
 * the tab marks the missing line. axe passes on the tab and on each kind of dialog.
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';
import { createTestCategory, csrfToken, deleteTestCategories } from './support/categories';
import { createTestGame, deleteTestGames, makeTestGameReady, readTestGame } from './support/games';
import { waitForHydration } from './support/hydration';
import { openLibrary, uniqueName, uploadInLibrary } from './support/media-library';
import { ADMIN_TEST_ORIGIN } from './support/test-servers';

function suffix(): string {
  return randomBytes(3).toString('hex');
}

async function expectNoAxeViolations(page: Page): Promise<void> {
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
}

const checklist = (page: Page) => page.getByRole('region', { name: 'Publish checklist' });
const statusSection = (page: Page) => page.getByRole('region', { name: 'Status' });
const actions = (page: Page) => page.getByRole('group', { name: 'Status actions' });
const requiredLine = (page: Page, label: string) =>
  checklist(page)
    .getByRole('list', { name: 'Required to publish' })
    .getByRole('listitem')
    .filter({ hasText: label });

async function openPublication(page: Page, gameId: string): Promise<void> {
  await page.goto(`/games/${gameId}/publication`);
  await expect(checklist(page).getByRole('list', { name: 'Required to publish' })).toBeVisible();
  await waitForHydration(actions(page));
}

/** Clicks an action, checks its dialog, and confirms with `confirmLabel`. */
async function confirmAction(
  page: Page,
  action: string,
  title: string,
  confirmLabel: string,
): Promise<void> {
  await actions(page).getByRole('button', { name: action, exact: true }).click();
  const dialog = page.getByRole('alertdialog', { name: title });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: confirmLabel, exact: true }).click();
  await expect(dialog).toBeHidden();
}

test.afterEach(deleteTestGames);
test.afterEach(deleteTestCategories);

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

test('a new game: each missing line links to its tab, and Publish stays off', async ({ page }) => {
  const game = await createTestGame(page, `Unready Game ${suffix()}`, []);
  await openPublication(page, game.id);

  await expect(requiredLine(page, 'Title and slug')).toContainText('Done');
  await expect(requiredLine(page, 'Icon and thumbnail')).toContainText('Missing');
  const publish = actions(page).getByRole('button', { name: 'Publish', exact: true });
  await expect(publish).toBeDisabled();
  await expect(publish).toHaveAccessibleDescription(
    'Complete every required line of the checklist first.',
  );
  await expect(actions(page).getByRole('button', { name: 'Schedule' })).toBeDisabled();
  await expectNoAxeViolations(page);

  await requiredLine(page, 'Icon and thumbnail')
    .getByRole('link', { name: 'Fix on the Media tab' })
    .click();
  await expect(page).toHaveURL(new RegExp(`/games/${game.id}/media$`));
});

/** A game with everything the checklist asks for, its Publication tab open. */
async function openReadyGame(page: Page, title: string): Promise<{ id: string }> {
  await openLibrary(page);
  const imageId = await uploadInLibrary(page, uniqueName('publication-icon'));
  const category = await createTestCategory(page, { name: `Publication ${suffix()}` });
  const game = await createTestGame(page, title, [category.id]);
  await makeTestGameReady(page, game.id, imageId);
  await openPublication(page, game.id);
  return game;
}

test('a ready game goes through every status change', async ({ page }) => {
  test.slow();
  const title = `Ready Game ${suffix()}`;
  const game = await openReadyGame(page, title);
  const status = async () => (await readTestGame(page, game.id)).status;

  await expect(
    checklist(page).getByRole('list', { name: 'Required to publish' }).getByText('Missing'),
  ).toHaveCount(0);
  await actions(page).getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('alertdialog', { name: `Publish '${title}'?` })).toBeVisible();
  await expectNoAxeViolations(page);
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Publish game', exact: true })
    .click();
  await expect(page.getByText('Game published')).toBeVisible();
  await expect(page.getByRole('link', { name: 'View on site (opens in a new tab)' })).toBeVisible();
  await expect(statusSection(page)).toContainText('Published: visible to everyone.');
  expect(await status()).toBe('PUBLISHED');

  await confirmAction(page, 'Hide', `Hide '${title}'?`, 'Hide game');
  await expect(page.getByText('Game hidden')).toBeVisible();
  await expect(page.getByRole('link', { name: 'View on site (opens in a new tab)' })).toBeHidden();
  expect(await status()).toBe('HIDDEN');

  // Schedule: the time is typed in the admin's own zone, which the dialog names.
  await actions(page).getByRole('button', { name: 'Schedule', exact: true }).click();
  const schedule = page.getByRole('alertdialog', { name: `Schedule '${title}'?` });
  await expect(schedule.getByText(/^Your time zone: /)).toBeVisible();
  const nextYear = new Date().getFullYear() + 1;
  await schedule.getByLabel('Publish on').fill(`${String(nextYear)}-06-15T09:30`);
  await expectNoAxeViolations(page);
  await schedule.getByRole('button', { name: 'Schedule publishing', exact: true }).click();
  await expect(schedule).toBeHidden();
  // Browsers write the time with "at" or a comma.
  const when = `15 June ${String(nextYear)}(,| at) 09:30`;
  await expect(page.getByText(new RegExp(`^Publish scheduled for ${when}`))).toBeVisible();
  await expect(statusSection(page)).toContainText(
    new RegExp(`Scheduled: it will be published on ${when}`),
  );
  expect(await status()).toBe('SCHEDULED');

  await confirmAction(
    page,
    'Cancel schedule',
    `Cancel the scheduled publish of '${title}'?`,
    'Cancel schedule',
  );
  await expect(statusSection(page)).toContainText('Draft: only admins can see it.');
  expect(await status()).toBe('DRAFT');

  // The emergency switch needs a reason; Publish is off while the game is disabled.
  await actions(page).getByRole('button', { name: 'Disable', exact: true }).click();
  const disable = page.getByRole('alertdialog', { name: `Disable '${title}' now?` });
  await expect(disable.getByRole('button', { name: 'Disable game' })).toBeDisabled();
  await disable.getByLabel('Reason (required)').fill('Checking the emergency switch.');
  await expectNoAxeViolations(page);
  await disable.getByRole('button', { name: 'Disable game' }).click();
  await expect(disable).toBeHidden();
  // The header says so beside the status.
  await expect(page.getByText('Disabled', { exact: true })).toBeVisible();
  await expect(
    actions(page).getByRole('button', { name: 'Publish', exact: true }),
  ).toHaveAccessibleDescription('This game is disabled. Enable it before publishing it.');

  await actions(page).getByRole('button', { name: 'Enable', exact: true }).click();
  const enable = page.getByRole('alertdialog', { name: `Enable '${title}' again?` });
  await enable.getByLabel('Reason (required)').fill('Switch checked.');
  await enable.getByRole('button', { name: 'Enable game' }).click();
  await expect(enable).toBeHidden();
  await expect(actions(page).getByRole('button', { name: 'Publish', exact: true })).toBeEnabled();

  await confirmAction(page, 'Archive', `Archive '${title}'?`, 'Archive game');
  await expect(page.getByText('Game archived')).toBeVisible();
  expect(await status()).toBe('ARCHIVED');
  // An archived game can be published again.
  await expect(actions(page).getByRole('button', { name: 'Publish', exact: true })).toBeEnabled();
});

test('the server refuses a game that stopped being ready, and the tab marks the line', async ({
  page,
}) => {
  test.slow();
  const title = `Stale Ready Game ${suffix()}`;
  const game = await openReadyGame(page, title);
  const publish = actions(page).getByRole('button', { name: 'Publish', exact: true });
  await expect(publish).toBeEnabled();

  // Someone takes the licence confirmation off while the tab is open.
  const latest = await readTestGame(page, game.id);
  const changed = await page.request.patch(`/api/v1/admin/games/${game.id}`, {
    headers: { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) },
    data: { isLicenseConfirmed: false, updatedAt: latest.updatedAt },
  });
  expect(changed.status()).toBe(200);

  await confirmAction(page, 'Publish', `Publish '${title}'?`, 'Publish game');
  await expect(checklist(page).getByRole('alert')).toHaveText(
    'Publishing was refused: the game is not ready. The lines marked below are missing.',
  );
  const licence = requiredLine(
    page,
    'Licensing information and the distribution rights confirmation',
  );
  await expect(licence).toHaveAttribute('data-refused', '');
  await expect(licence).toContainText('Missing');
  await expect(publish).toBeDisabled();
  expect((await readTestGame(page, game.id)).status).toBe('DRAFT');
  await expectNoAxeViolations(page);
});
