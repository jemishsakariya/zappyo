/**
 * P2-AD-15: the game editor's Content tab in a real browser, against the real API. The rich-text sections
 * and the controls (added, reordered with the keyboard and the Move buttons, removed, an empty row left
 * out) are saved, cleaned by the API, and come back the same after a reload. A save made from an older
 * version opens the stale-update dialog. Without `games.edit` the tab is read only. axe passes on each.
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';
import { z } from 'zod';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';
import { csrfToken } from './support/categories';
import { createTestGame, deleteTestGames } from './support/games';
import { waitForHydration } from './support/hydration';
import { typeInEditor } from './support/rich-text-typing';
import { ADMIN_TEST_ORIGIN } from './support/test-servers';

const ContentSchema = z.object({
  data: z.object({
    updatedAt: z.string(),
    howToPlayHtml: z.string(),
    tipsHtml: z.string(),
    controls: z.array(z.object({ key: z.string(), action: z.string() })),
  }),
});

function suffix(): string {
  return randomBytes(3).toString('hex');
}

async function expectNoAxeViolations(page: Page): Promise<void> {
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
}

const form = (page: Page) => page.getByRole('form', { name: 'Content' });
const controls = (page: Page) => form(page).getByRole('group', { name: 'Controls' });
const saveButton = (page: Page) => form(page).getByRole('button', { name: 'Save' });

async function openContent(page: Page, gameId: string): Promise<void> {
  await page.goto(`/games/${gameId}/content`);
  await expect(form(page)).toBeVisible();
  await waitForHydration(page.getByRole('main'));
  await expect(form(page).getByRole('textbox', { name: 'How to play' })).toBeVisible();
}

async function readContent(
  page: Page,
  gameId: string,
): Promise<z.infer<typeof ContentSchema>['data']> {
  const response = await page.request.get(`/api/v1/admin/games/${gameId}`);
  expect(response.status()).toBe(200);
  return ContentSchema.parse(await response.json()).data;
}

/** The control rows as "key: action", in order. */
async function rows(page: Page): Promise<string[]> {
  const list = controls(page).getByRole('list', { name: 'Controls' });
  const items = await list.getByRole('listitem').all();
  return Promise.all(
    items.map(async (item) => {
      const boxes = item.getByRole('textbox');
      return `${await boxes.nth(0).inputValue()}: ${await boxes.nth(1).inputValue()}`;
    }),
  );
}

test.afterEach(deleteTestGames);

test.describe('with games.edit', () => {
  test.beforeEach(async ({ context }) => {
    await signInThroughApi(context, await createTestAdmin());
  });

  test('the sections and the controls save, and come back the same after a reload', async ({
    page,
  }) => {
    test.slow();
    const game = await createTestGame(page, `Content Game ${suffix()}`, []);
    await openContent(page, game.id);
    await expect(controls(page).getByText('No controls yet.')).toBeVisible();
    await expectNoAxeViolations(page);

    await form(page).getByRole('textbox', { name: 'How to play' }).click();
    await typeInEditor(page, 'Reach the flag before the timer ends.');
    await form(page).getByRole('textbox', { name: 'Tips and tricks' }).click();
    await page.keyboard.press('ControlOrMeta+B');
    await typeInEditor(page, 'Run');
    await page.keyboard.press('ControlOrMeta+B');
    await typeInEditor(page, ' past the spikes.');

    const add = controls(page).getByRole('button', { name: 'Add a control' });
    await add.click();
    await expect(controls(page).getByLabel('Control 1 key')).toBeFocused();
    await page.keyboard.type('Space');
    await controls(page).getByLabel('Control 1 action').fill('Jump');
    await add.click();
    await controls(page).getByLabel('Control 2 key').fill('Arrows');
    await controls(page).getByLabel('Control 2 action').fill('Move');
    await add.click();
    await controls(page).getByLabel('Control 3 key').fill('Shift');
    await controls(page).getByLabel('Control 3 action').fill('Run');
    // A fourth row left empty is not saved.
    await add.click();
    await expect(controls(page).getByText('4 of 30')).toBeVisible();

    // Shift to the top with the keyboard on its grip, then Arrows down with its button.
    await controls(page).getByRole('button', { name: 'Move Control 3', exact: true }).focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Space');
    await expect
      .poll(() => rows(page))
      .toEqual(['Shift: Run', 'Space: Jump', 'Arrows: Move', ': ']);
    await controls(page).getByRole('button', { name: 'Move Control 3 down' }).click();
    await controls(page).getByRole('button', { name: 'Remove Control 2' }).click();
    await expect(add).toBeFocused();
    await expect.poll(() => rows(page)).toEqual(['Shift: Run', ': ', 'Arrows: Move']);
    await expectNoAxeViolations(page);

    await saveButton(page).click();
    await expect(page.getByText('Game saved')).toBeVisible();
    await expect.poll(() => rows(page)).toEqual(['Shift: Run', 'Arrows: Move']);

    const saved = await readContent(page, game.id);
    expect(saved.controls).toEqual([
      { key: 'Shift', action: 'Run' },
      { key: 'Arrows', action: 'Move' },
    ]);
    expect(saved.howToPlayHtml).toBe('<p>Reach the flag before the timer ends.</p>');
    expect(saved.tipsHtml).toBe('<p><strong>Run</strong> past the spikes.</p>');

    await page.reload();
    await openContent(page, game.id);
    await expect.poll(() => rows(page)).toEqual(['Shift: Run', 'Arrows: Move']);
    await expect(form(page).getByRole('textbox', { name: 'How to play' })).toHaveText(
      'Reach the flag before the timer ends.',
    );
    await expect(
      form(page).getByRole('textbox', { name: 'Tips and tricks' }).locator('strong'),
    ).toHaveText('Run');
  });

  test('a half-filled row is named on its box, and nothing is saved', async ({ page }) => {
    const game = await createTestGame(page, `Half Row ${suffix()}`, []);
    await openContent(page, game.id);
    await controls(page).getByRole('button', { name: 'Add a control' }).click();
    await controls(page).getByLabel('Control 1 key').fill('W');
    await saveButton(page).click();
    await expect(controls(page).getByText('Say what the key does.')).toBeVisible();
    await expect(controls(page).getByLabel('Control 1 action')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await expectNoAxeViolations(page);
    expect((await readContent(page, game.id)).updatedAt).toBe(game.updatedAt);
  });

  test('a save made from an older version opens the stale-update dialog', async ({ page }) => {
    const game = await createTestGame(page, `Stale Content ${suffix()}`, []);
    await openContent(page, game.id);

    // Someone else saves the controls meanwhile.
    const elsewhere = await page.request.patch(`/api/v1/admin/games/${game.id}`, {
      headers: { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) },
      data: { controls: [{ key: 'W', action: 'Climb' }], updatedAt: game.updatedAt },
    });
    expect(elsewhere.status()).toBe(200);

    await controls(page).getByRole('button', { name: 'Add a control' }).click();
    await controls(page).getByLabel('Control 1 key').fill('Space');
    await controls(page).getByLabel('Control 1 action').fill('Jump');
    await saveButton(page).click();
    const dialog = page.getByRole('alertdialog', {
      name: 'Someone else saved this while you were editing',
    });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Controls:');
    await expect(dialog).toContainText('Space: Jump');
    await expectNoAxeViolations(page);

    await dialog.getByRole('button', { name: 'Load the latest version' }).click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => rows(page)).toEqual(['W: Climb']);
    await controls(page).getByRole('button', { name: 'Add a control' }).click();
    await controls(page).getByLabel('Control 2 key').fill('Space');
    await controls(page).getByLabel('Control 2 action').fill('Jump');
    await saveButton(page).click();
    await expect(page.getByText('Game saved')).toBeVisible();
    expect((await readContent(page, game.id)).controls).toEqual([
      { key: 'W', action: 'Climb' },
      { key: 'Space', action: 'Jump' },
    ]);
  });
});

test('without games.edit the Content tab is read only', async ({ page, context }) => {
  await signInThroughApi(context, await createTestAdmin());
  const game = await createTestGame(page, `Viewed Content ${suffix()}`, []);
  const saved = await page.request.patch(`/api/v1/admin/games/${game.id}`, {
    headers: { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) },
    data: {
      howToPlayHtml: '<p>Tap to jump.</p>',
      controls: [{ key: 'Tap', action: 'Jump' }],
      updatedAt: game.updatedAt,
    },
  });
  expect(saved.status()).toBe(200);
  await context.clearCookies();
  await signInThroughApi(context, await createTestAdmin({ roles: ['analytics-viewer'] }));

  try {
    await openContent(page, game.id);
    const howToPlay = form(page).getByRole('textbox', { name: 'How to play' });
    await expect(howToPlay).toHaveText('Tap to jump.');
    await expect(howToPlay).toHaveAttribute('aria-readonly', 'true');
    await expect(controls(page).getByRole('listitem')).toHaveText(['TapJump']);
    await expect(controls(page).getByRole('textbox')).toHaveCount(0);
    await expect(form(page).getByRole('button', { name: /^(Save|Remove|Add |Move )/ })).toHaveCount(
      0,
    );
    await expectNoAxeViolations(page);
  } finally {
    // The super admin bins it after the test, even when the test fails.
    await context.clearCookies();
    await signInThroughApi(context, await createTestAdmin());
  }
});
