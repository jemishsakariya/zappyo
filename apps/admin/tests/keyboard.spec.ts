/**
 * P8-AD-03: the ten most used flows with the keyboard alone (kyp/adminpanel/ui-ux.md section 13): sign-in
 * with two-factor, the games list, the game editor, a build upload, its preview, publishing, reordering
 * categories, the page editor, a submission review and the settings. No test here clicks: every control is
 * reached with Tab (`tabTo`, which also checks that each control focus lands on shows a focus ring) and
 * used with Enter, Space, the arrows or typing. The same file checks that a failed save moves focus to
 * the field to fix, that the build status and the toasts are announced through live regions that stay in
 * the page, and that a person who asks for less motion gets none.
 *
 * What a screen reader says is not checked here: that pass is a manual one (kyp/adminpanel/testing.md
 * section 8, accessibility).
 */
import { randomBytes } from 'node:crypto';

import type { Page } from '@playwright/test';
import { fixtureBytes } from '@zappyo/test-fixtures';
import { z } from 'zod';

import { createTestAdmin, resetSignInLimits, upcomingTotpCode } from './support/admin-accounts';
import { createTestCategory, deleteTestCategories } from './support/categories';
import { expect, test } from './support/fixtures';
import { createTestGame, deleteTestGames, makeTestGameReady } from './support/games';
import { waitForHydration } from './support/hydration';
import { activate, focusStop, isFocused, tabTo } from './support/keyboard';
import { openLibrary, uniqueName, uploadInLibrary } from './support/media-library';
import {
  deleteSeededItems,
  seedItems,
  withDatabase,
  type SeededItems,
} from './support/seeded-items';
import { holdSettingsGroup, readSettingsValues, writeSettingsValues } from './support/settings';
import { createTestTag, deleteTestTags } from './support/tags';

/** The worker scans and unpacks a build; on a busy machine that takes a while. */
const PROCESSED_TIMEOUT_MS = 90_000;

function suffix(): string {
  return randomBytes(3).toString('hex');
}

/** The polite live region of the toasts, which is always in the page. */
const toasts = (page: Page) =>
  page.getByRole('region', { name: 'Notifications' }).getByRole('status');

/** The game editor's tab links. */
const editorTab = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Game sections' }).getByRole('link', { name });

let seeded: SeededItems;

test.beforeAll(async () => {
  seeded = await seedItems('Keyboard');
});

test.afterAll(async () => {
  await deleteSeededItems(seeded);
});

test.afterEach(deleteTestGames);
test.afterEach(deleteTestTags);
test.afterEach(deleteTestCategories);

test('1. sign in with two-factor, then skip to the content', async ({ page }) => {
  const admin = await createTestAdmin({ twoFactor: true });
  await resetSignInLimits();
  await page.goto('/login');
  const email = page.getByLabel('Email');
  await waitForHydration(email);

  await tabTo(page, email);
  await page.keyboard.type(admin.email);
  await tabTo(page, page.getByLabel('Password'));
  await page.keyboard.type(admin.password);
  await page.keyboard.press('Enter');

  await expect(page).toHaveURL('/login/two-factor');
  const code = page.getByLabel('Six-digit code');
  await waitForHydration(code);
  if (!(await isFocused(code))) {
    await tabTo(page, code);
  }
  // The code is sent once six digits are in.
  await page.keyboard.type(upcomingTotpCode(admin.totpSecret ?? ''));
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // The sign-in form went away with the screen; focus is on the dashboard, not lost.
  await expect(page.getByRole('main')).toBeFocused();

  // On a page loaded in full, the first Tab is the skip link; it takes focus past the sidebar.
  await page.reload();
  await waitForHydration(page.getByRole('main'));
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).toBeFocused();
  expect((await focusStop(page))?.hasRing).toBe(true);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
});

test('2. the games list: search with /, page, filter and open a game', async ({
  page,
  signInAs,
}) => {
  await signInAs();
  const id = suffix();
  const category = await createTestCategory(page, { name: `Keys category ${id}` });
  await createTestGame(page, `Keys in category ${id}`, [category.id]);
  await createTestGame(page, `Keys elsewhere ${id}`, []);
  // One game a page, so the two games of the test make two pages.
  await page.goto('/games?pageSize=1');
  await expect(page.getByRole('heading', { level: 1, name: 'Games' })).toBeVisible();
  await waitForHydration(page.getByRole('main'));

  // `/` jumps to the table's search (ui-ux.md section 13).
  await page.keyboard.press('/');
  await expect(
    page.getByRole('searchbox', { name: 'Search by title, slug or game key' }),
  ).toBeFocused();
  await page.keyboard.type(id);
  await expect(page).toHaveURL(new RegExp(`q=${id}`));
  const table = page.getByRole('table', { name: 'Games' });
  const pagination = page.getByRole('navigation', { name: 'Pagination' });
  await expect(pagination).toContainText('Page 1 of 2');
  const firstRow = await table.getByRole('link', { name: /^Keys / }).textContent();
  await activate(page, pagination.getByRole('button', { name: 'Next' }));
  await expect(page).toHaveURL(/page=2/);
  await expect(table.getByRole('link', { name: /^Keys / })).not.toHaveText(firstRow ?? '');
  // The page size is a native select: the arrow keys change it.
  await activate(page, pagination.getByLabel('Rows per page'), 'ArrowDown');
  // 24 is the default size, which the URL leaves out; the first page again.
  await expect(page).not.toHaveURL(/pageSize=|page=2/);
  await expect(table.getByRole('link', { name: `Keys elsewhere ${id}` })).toBeVisible();

  const categoryFilter = page.getByRole('combobox', { name: 'Category', exact: true });
  // A native select takes the option whose name is typed.
  await tabTo(page, categoryFilter);
  await page.keyboard.type(`Keys category ${id}`);
  await expect(page).toHaveURL(new RegExp(`categoryId=${category.id}`));
  await expect(table.getByRole('link', { name: `Keys elsewhere ${id}` })).toHaveCount(0);

  // A filter chip is removed with the keyboard too.
  const chip = page.getByRole('button', { name: `Remove Category: Keys category ${id}` });
  await activate(page, chip);
  await expect(page).not.toHaveURL(/categoryId=/);
  await expect(table.getByRole('link', { name: `Keys elsewhere ${id}` })).toBeVisible();

  await activate(page, table.getByRole('link', { name: `Keys in category ${id}` }));
  await expect(page).toHaveURL(/\/games\/[0-9a-f-]{36}\/basic$/);
  await expect(
    page.getByRole('heading', { level: 1, name: `Keys in category ${id}` }),
  ).toBeVisible();
});

test('3. the game editor: change the Basic tab, choose a category and a tag, save with Ctrl+S', async ({
  page,
  signInAs,
}) => {
  await signInAs();
  const id = suffix();
  await createTestCategory(page, { name: `Keys racing ${id}` });
  await createTestTag(page, `Keys fast ${id}`);
  const game = await createTestGame(page, `Keys editor ${id}`, []);
  await page.goto(`/games/${game.id}/basic`);
  const form = page.getByRole('form', { name: 'Basic' });
  const title = form.getByLabel('Title (required)');
  await waitForHydration(title);

  await tabTo(page, title);
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type(`Keys kart ${id}`);
  await expect(form.getByLabel('Slug (required)')).toHaveValue(`keys-kart-${id}`);

  const addCategory = form.getByLabel('Add a category');
  // The select only chooses (typing picks the option by name); Add category adds it.
  await tabTo(page, addCategory);
  await page.keyboard.type(`Keys racing ${id}`);
  await activate(page, form.getByRole('button', { name: 'Add category' }));
  await expect(addCategory).toBeFocused();
  await expect(
    form.getByRole('group', { name: 'Primary category' }).getByRole('radio', {
      name: `Keys racing ${id}`,
    }),
  ).toBeChecked();

  await tabTo(page, form.getByLabel('Find a tag to add'));
  await page.keyboard.type(`Keys fast ${id}`);
  await activate(page, form.getByRole('button', { name: `Add Keys fast ${id}` }));
  await expect(form.getByRole('list', { name: 'Chosen tags' })).toHaveText(`Keys fast ${id}`);

  await page.keyboard.press('ControlOrMeta+S');
  await expect(toasts(page)).toContainText('Game saved');
  await expect(page.getByRole('heading', { level: 1, name: `Keys kart ${id}` })).toBeVisible();

  // The tabs are links in one navigation: Enter on Media opens it.
  await activate(page, editorTab(page, 'Media'), 'Enter');
  await expect(page).toHaveURL(new RegExp(`/games/${game.id}/media$`));
});

test('a failed save moves focus to the field to fix, which names its error', async ({
  page,
  signInAs,
}) => {
  await signInAs();
  const game = await createTestGame(page, `Keys error ${suffix()}`, []);
  await page.goto(`/games/${game.id}/basic`);
  const title = page.getByRole('form', { name: 'Basic' }).getByLabel('Title (required)');
  await waitForHydration(title);
  await tabTo(page, title);
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Backspace');
  // Away from the field, then save: focus comes back to it.
  await page.keyboard.press('Tab');
  await page.keyboard.press('ControlOrMeta+S');
  await expect(title).toBeFocused();
  await expect(title).toHaveAttribute('aria-invalid', 'true');
  await expect(title).toHaveAccessibleDescription('Must not be empty.');
});

test('a missing line of the publish checklist takes focus to its tab', async ({
  page,
  signInAs,
}) => {
  await signInAs();
  const game = await createTestGame(page, `Keys checklist ${suffix()}`, []);
  await page.goto(`/games/${game.id}/publication`);
  const fix = page
    .getByRole('list', { name: 'Required to publish' })
    .getByRole('link', { name: 'Fix on the Media tab' });
  await waitForHydration(fix);
  await activate(page, fix);
  await expect(page).toHaveURL(new RegExp(`/games/${game.id}/media$`));
  // The link went away with the Publication tab: focus is on the new tab's content, not lost, so the
  // next Tab starts there.
  await expect(page.getByRole('main')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.closest('main') !== null))
    .toBe(true);
});

test('4 and 5. upload a build, hear it become ready, and preview it', async ({
  page,
  signInAs,
}) => {
  test.slow();
  await signInAs();
  const game = await createTestGame(page, `Keys build ${suffix()}`, []);
  // The game host answers with a tiny page: this test checks the panel, not the proxy.
  await page.route(
    (url) => url.hostname.endsWith('.games.localhost'),
    (route) =>
      route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: '<!doctype html><html lang="en"><title>Game</title><h1>Running</h1></html>',
      }),
  );
  // The build's answers say "queued" until the test lets them through, so the live region is seen
  // before the build ends, however fast the worker is.
  let holdQueued = true;
  await page.route(/\/api\/v1\/admin\/games\/[^/]+\/builds\/[^/?]+$/, async (route) => {
    const response = await route.fetch();
    const body: unknown = await response.json();
    const parsed = z.object({ data: z.record(z.string(), z.unknown()) }).safeParse(body);
    if (!holdQueued || !parsed.success || route.request().method() !== 'GET') {
      await route.fulfill({ response });
      return;
    }
    await route.fulfill({
      response,
      json: { ...parsed.data, data: { ...parsed.data.data, status: 'QUEUED' } },
    });
  });

  await page.goto(`/games/${game.id}/builds`);
  const choose = page
    .getByRole('group', { name: 'Upload a build' })
    .getByRole('button', { name: 'Choose ZIP file' });
  await waitForHydration(choose);
  // It is off until the upload limits have loaded.
  await expect(choose).toBeEnabled();
  // Listening before the first key: Playwright takes over the file dialog only once it is listening.
  const chosen = page.waitForEvent('filechooser');
  await tabTo(page, choose);
  await page.keyboard.press('Enter');
  const chooser = await chosen;
  await chooser.setFiles({
    name: 'html5-minimal.zip',
    mimeType: 'application/zip',
    buffer: fixtureBytes('html5-minimal.zip'),
  });

  // The panel's live region says what the build is doing; the same region then says it is ready.
  const panel = page.getByRole('region', { name: 'Version 1' });
  const announcement = panel.getByRole('status');
  await expect(announcement).toHaveText('Waiting to be processed.');
  await announcement.evaluate((node) => {
    node.setAttribute('data-watched', '');
  });
  holdQueued = false;
  await expect(panel.locator('[role="status"][data-watched]')).toHaveText(
    'This version is ready.',
    { timeout: PROCESSED_TIMEOUT_MS },
  );

  await activate(page, panel.getByRole('link', { name: 'Preview' }));
  await expect(page).toHaveURL(new RegExp(`/games/${game.id}/builds/[^/]+/preview$`));
  const play = page.getByRole('button', { name: /^Play / });
  await waitForHydration(play);
  await activate(page, play);
  await expect(page.frameLocator('iframe').getByRole('heading', { name: 'Running' })).toBeVisible();

  // The device width is a radio group: Tab reaches the chosen one, the arrows move the choice.
  const devices = page.getByRole('group', { name: 'Device width' });
  const checked = devices.getByRole('radio', { checked: true });
  await tabTo(page, checked, { backwards: true });
  await page.keyboard.press('ArrowRight');
  await expect(devices.getByRole('radio', { checked: true })).not.toHaveAccessibleName(
    (await checked.getAttribute('aria-label')) ?? 'Desktop',
  );
});

test('6. publish a ready game, and Escape closes a dialog back to its button', async ({
  page,
  signInAs,
}) => {
  test.slow();
  await signInAs();
  await openLibrary(page);
  const imageId = await uploadInLibrary(page, uniqueName('keys-icon'));
  const category = await createTestCategory(page, { name: `Keys publish ${suffix()}` });
  const title = `Keys publish ${suffix()}`;
  const game = await createTestGame(page, title, [category.id]);
  await makeTestGameReady(page, game.id, imageId);
  await page.goto(`/games/${game.id}/publication`);
  const actions = page.getByRole('group', { name: 'Status actions' });
  const publish = actions.getByRole('button', { name: 'Publish', exact: true });
  await waitForHydration(publish);
  await expect(publish).toBeEnabled();

  await activate(page, publish);
  const dialog = page.getByRole('alertdialog', { name: `Publish '${title}'?` });
  await expect(dialog).toBeVisible();
  // Focus is inside the dialog, and Tab stays there.
  await expect
    .poll(() => dialog.evaluate((node) => node.contains(document.activeElement)))
    .toBe(true);
  await activate(page, dialog.getByRole('button', { name: 'Publish', exact: true }));
  await expect(dialog).toBeHidden();
  await expect(toasts(page)).toContainText('Game published');

  const hide = actions.getByRole('button', { name: 'Hide', exact: true });
  await activate(page, hide);
  await expect(page.getByRole('alertdialog', { name: `Hide '${title}'?` })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(hide).toBeFocused();
});

test('7. reorder categories with the grip: Space, an arrow, Space', async ({ page, signInAs }) => {
  await signInAs();
  const id = suffix();
  const parent = await createTestCategory(page, { name: `Keys tree ${id}` });
  for (const name of ['Alpha', 'Beta']) {
    await createTestCategory(page, { name: `Keys ${name} ${id}`, parentId: parent.id });
  }
  await page.goto('/categories');
  const tree = page.getByRole('list', { name: 'Categories' });
  await waitForHydration(tree);
  const grip = page.getByRole('button', { name: `Move Keys Beta ${id}` });
  await tabTo(page, grip, { limit: 400 });

  const saved = page.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' &&
      new URL(response.url()).pathname === '/api/v1/admin/categories/order',
  );
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Space');
  expect((await saved).status()).toBe(200);
  await expect(toasts(page)).toContainText('Order saved');
  // The grip keeps focus after the move, so the next move is one key away.
  await expect(grip).toBeFocused();
  const names = await tree
    .getByRole('button', { name: /^Move Keys (Alpha|Beta) / })
    .evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label')));
  expect(names).toEqual([`Move Keys Beta ${id}`, `Move Keys Alpha ${id}`]);
});

test('8. the page editor: change the title and the text, save the draft', async ({
  page,
  signInAs,
}) => {
  await signInAs({ roles: ['content-manager'] });
  await page.goto(`/pages/${seeded.pageId}`);
  const form = page.getByRole('form', { name: 'Page' });
  const title = form.getByLabel('Title (required)');
  await waitForHydration(title);

  await tabTo(page, title);
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('Keyboard page');
  const content = form.getByRole('textbox', { name: 'Content' });
  await tabTo(page, content);
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type(' Typed with the keyboard.', { delay: 20 });
  await activate(page, form.getByRole('button', { name: 'Save draft' }));
  await expect(toasts(page)).toContainText(/saved/i);
  await expect(content).toContainText('Typed with the keyboard.');
});

test('9. a submission review: ask for changes, the empty message takes focus first', async ({
  page,
  signInAs,
}) => {
  await signInAs({ roles: ['submission-reviewer'] });
  await page.goto(`/submissions/${seeded.submissionId}`);
  const decision = page.getByRole('region', { name: 'Decision' });
  const requestChanges = decision.getByRole('button', { name: 'Request changes' });
  await waitForHydration(requestChanges);

  await activate(page, requestChanges);
  const dialog = page.getByRole('dialog', { name: /^Ask for changes to / });
  await expect(dialog).toBeVisible();
  const send = dialog.getByRole('button', { name: 'Ask for changes' });
  await activate(page, send);
  const message = dialog.getByRole('textbox', { name: 'Message to the developer (required)' });
  await expect(message).toBeFocused();
  await expect(message).toHaveAttribute('aria-invalid', 'true');
  await page.keyboard.type('Please add sound.');
  await activate(page, send);
  await expect(toasts(page)).toContainText('Changes requested. The developer is emailed.');
  await withDatabase(async (client) => {
    const row = await client.query<{ status: string }>(
      'select status from game_submissions where id = $1',
      [seeded.submissionId],
    );
    expect(row.rows[0]?.status).toBe('CHANGES_REQUESTED');
  });
});

test('10. the settings: change a value and save with the keyboard', async ({ page, signInAs }) => {
  await signInAs({ roles: ['administrator'] });
  const release = await holdSettingsGroup('general');
  const before = await readSettingsValues(page, 'general');
  try {
    await page.goto('/system/settings/general');
    const form = page.getByRole('form', { name: 'General settings' });
    const tagline = form.getByRole('textbox', { name: /Tagline/ });
    await waitForHydration(tagline);
    await tabTo(page, tagline);
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type(`Played with keys ${suffix()}`);
    await activate(page, form.getByRole('button', { name: 'Save' }));
    await expect(toasts(page)).toContainText('General settings saved');
  } finally {
    try {
      await writeSettingsValues(page, 'general', before);
    } finally {
      await release();
    }
  }
});

test('with reduced motion asked for, nothing moves', async ({ page, signInAs }) => {
  await signInAs();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/games');
  const newGame = page.getByRole('link', { name: 'New game' });
  await waitForHydration(newGame);
  const motion = () =>
    page.evaluate(() => {
      const styled = [...document.querySelectorAll('main *, [role="alertdialog"] *')];
      return {
        running: document.getAnimations().length,
        moving: styled.filter((node) => {
          const style = getComputedStyle(node);
          const durations = `${style.transitionDuration},${style.animationDuration}`;
          return durations.split(',').some((value) => Number.parseFloat(value) > 0);
        }).length,
      };
    });
  expect(await motion()).toEqual({ running: 0, moving: 0 });

  // Without the wish, the same screen has transitions: the check above is not empty by chance.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  expect((await motion()).moving).toBeGreaterThan(0);
});
