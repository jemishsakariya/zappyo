/**
 * P1-AD-20: the welcome dashboard against the real API. It greets the admin, names their role, and offers
 * a shortcut for each section their permissions open. Axe finds nothing in either theme.
 *
 * P2-AD-23: the games and builds numbers. Each status's number matches the games list filtered by it, and
 * a new upload is listed among the latest builds, linked to its page.
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';
import { fixtureBytes } from '@zappyo/test-fixtures';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';
import { createTestGame, deleteTestGames } from './support/games';
import { CLICK_EFFECT_TIMEOUT_MS, clickUntil, waitForHydration } from './support/hydration';

test.afterEach(deleteTestGames);

function gamesByStatus(page: Page) {
  return page.getByRole('region', { name: 'Games by status' });
}

/** A status's link in the card, named by the status and its number: "Draft 3". */
function statusLink(page: Page, status: string) {
  return gamesByStatus(page).getByRole('link', { name: new RegExp(`^${status} \\d+$`) });
}

/** The number in a status's link. */
async function countInLink(page: Page, status: string): Promise<number> {
  return Number(await statusLink(page, status).locator('[data-count]').textContent());
}

/** The total under the games list ("1–24 of 60" gives 60), or 0 when the list says nothing matches. */
async function listTotal(page: Page): Promise<number> {
  const range = page.getByRole('navigation', { name: 'Pagination' });
  const none = page.getByRole('heading', { name: 'No games match these filters' });
  await expect(range.or(none)).toBeVisible();
  if (await none.isVisible()) {
    return 0;
  }
  const text = (await range.textContent()) ?? '';
  return Number(/ of ([\d,]+)/u.exec(text)?.[1]?.replaceAll(',', '') ?? Number.NaN);
}

function shortcuts(page: Page) {
  return page.getByRole('region', { name: 'Where to go' }).getByRole('link');
}

test('a Super Admin is greeted and can open each section from its shortcut', async ({
  page,
  context,
}) => {
  const admin = await createTestAdmin();
  await signInThroughApi(context, admin);
  await page.goto('/');

  await expect(
    page.getByRole('heading', { level: 1, name: `Welcome, ${admin.displayName}` }),
  ).toBeVisible();
  await expect(page.getByText('Your role: Super Admin.')).toBeVisible();
  await expect(shortcuts(page)).toHaveCount(40);

  await page
    .getByRole('region', { name: 'Where to go' })
    .getByRole('link', { name: /^Games/ })
    .click();
  await expect(page).toHaveURL(/\/games$/);
  await page.goBack();
  await page
    .getByRole('region', { name: 'Where to go' })
    .getByRole('link', { name: /^Categories/ })
    .click();
  await expect(page).toHaveURL(/\/categories$/);
  await page.goBack();
  await page
    .getByRole('region', { name: 'Where to go' })
    .getByRole('link', { name: /^Tags/ })
    .click();
  await expect(page).toHaveURL(/\/tags$/);
  await page.goBack();
  await page
    .getByRole('region', { name: 'Where to go' })
    .getByRole('link', { name: /^Media/ })
    .click();
  await expect(page).toHaveURL(/\/media$/);
  await page.goBack();
  await page
    .getByRole('region', { name: 'Where to go' })
    .getByRole('link', { name: /^Collections/ })
    .click();
  await expect(page).toHaveURL(/\/collections$/);
  await page.goBack();
  await page
    .getByRole('region', { name: 'Where to go' })
    .getByRole('link', { name: /^Homepage/ })
    .click();
  await expect(page).toHaveURL(/\/homepage$/);
  await page.goBack();
  await page
    .getByRole('region', { name: 'Where to go' })
    .getByRole('link', { name: /^Pages/ })
    .click();
  await expect(page).toHaveURL(/\/pages$/);
  await page.goBack();
  await page
    .getByRole('region', { name: 'Where to go' })
    .getByRole('link', { name: /^Blog posts/ })
    .click();
  await expect(page).toHaveURL(/\/blog\/posts$/);
  await page.goBack();
  await page
    .getByRole('region', { name: 'Where to go' })
    .getByRole('link', { name: /^SEO settings/ })
    .click();
  await expect(page).toHaveURL(/\/seo\/settings$/);
  await page.goBack();
  await page
    .getByRole('region', { name: 'Where to go' })
    .getByRole('link', { name: /^Redirects/ })
    .click();
  await expect(page).toHaveURL(/\/seo\/redirects$/);
  await page.goBack();
  await page
    .getByRole('region', { name: 'Where to go' })
    .getByRole('link', { name: /^Roles/ })
    .click();
  await expect(page).toHaveURL(/\/system\/roles$/);
  await page.goBack();
  await page
    .getByRole('region', { name: 'Where to go' })
    .getByRole('link', { name: /^Settings/ })
    .click();
  await expect(page).toHaveURL(/\/system\/settings\/games$/);
  await page.goBack();
  await page
    .getByRole('region', { name: 'Where to go' })
    .getByRole('link', { name: /^My account/ })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'My account' })).toBeVisible();
});

test('an admin who cannot manage admins sees only the sections their role opens', async ({
  page,
  context,
}) => {
  // The Analytics Viewer may view games, ads and analytics (read-only), and the jobs (games.view).
  await signInThroughApi(context, await createTestAdmin({ roles: ['analytics-viewer'] }));
  await page.goto('/');
  const names = [
    'Games',
    'Ads overview',
    'Ad providers',
    'Placements',
    'Ad units',
    'Campaigns',
    'Ad reports',
    'Analytics',
    'Jobs',
    'My account',
  ];
  await expect(shortcuts(page)).toHaveCount(names.length);
  for (const [index, name] of names.entries()) {
    await expect(shortcuts(page).nth(index)).toHaveText(new RegExp(`^${name}`, 'u'));
  }
});

test('the dashboard passes axe in both themes', async ({ page, context }) => {
  await signInThroughApi(context, await createTestAdmin());
  await page.goto('/');
  await expect(shortcuts(page)).toHaveCount(40);
  for (const theme of ['dark', 'light']) {
    await page.evaluate((value) => {
      document.documentElement.dataset.theme = value;
    }, theme);
    await page.waitForFunction(() =>
      document.getAnimations().every((animation) => !(animation instanceof CSSTransition)),
    );
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  }
});

test('each status number matches the games list filtered by that status', async ({
  page,
  context,
}) => {
  test.slow();
  await signInThroughApi(context, await createTestAdmin());
  await createTestGame(page, `Dashboard Game ${randomBytes(3).toString('hex')}`, []);
  for (const [status, value] of [
    ['Draft', 'DRAFT'],
    ['Published', 'PUBLISHED'],
    ['Archived', 'ARCHIVED'],
  ] as const) {
    // Other browser tests add games at the same time: read both again until they agree.
    await expect(async () => {
      await page.goto('/');
      await waitForHydration(gamesByStatus(page).getByRole('link').first());
      const shown = await countInLink(page, status);
      await statusLink(page, status).click();
      await expect(page).toHaveURL(new RegExp(`/games\\?status=${value}$`));
      expect(await listTotal(page)).toBe(shown);
    }).toPass({ timeout: 30_000 });
  }
  await page.goto('/');
  expect(await countInLink(page, 'Draft')).toBeGreaterThan(0);
});

test('a new upload is listed among the latest builds and opens its page', async ({
  page,
  context,
}) => {
  test.slow();
  await signInThroughApi(context, await createTestAdmin());
  const title = `Latest Build Game ${randomBytes(3).toString('hex')}`;
  const game = await createTestGame(page, title, []);
  await page.goto(`/games/${game.id}/builds`);
  const upload = page.getByRole('group', { name: 'Upload a build' });
  const button = upload.getByRole('button', { name: 'Choose ZIP file' });
  await waitForHydration(button);
  const chooser = await clickUntil(button, () =>
    page.waitForEvent('filechooser', { timeout: CLICK_EFFECT_TIMEOUT_MS }),
  );
  await chooser.setFiles({
    name: 'html5-minimal.zip',
    mimeType: 'application/zip',
    buffer: fixtureBytes('html5-minimal.zip'),
  });
  await expect(upload.getByRole('status')).toContainText('is uploaded');

  await page.goto('/');
  const latest = page.getByRole('region', { name: 'Latest builds' });
  const link = latest.getByRole('link').filter({ hasText: title });
  await expect(link).toContainText('Version 1');
  await expect(page.getByRole('region', { name: 'Builds', exact: true })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await link.click();
  await expect(page).toHaveURL(new RegExp(`/games/${game.id}/builds/[0-9a-f-]{36}$`));
});
